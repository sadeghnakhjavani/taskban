'use client'

import { ChevronDown, Crosshair } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { localizeDigits } from '@/lib/i18n/digits'
import type { Locale, MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { toast } from 'sonner'

import { CardLauncher } from './CardLauncher'
import { FA_DAYS, EN_DAYS, FA_MONTHS, monthTitle, startOfDay, weekStart, ymd } from './DuePicker'
import { shortDay } from './DueRangePicker'
import type { ProjectTask, ProjectTaskData } from './ProjectTasks'
import { STATUS_COLOR, STATUS_LABEL, STATUSES, type TaskStatus } from './status'

type Zoom = 'day' | 'month' | 'week'
const ZOOMS: Zoom[] = ['day', 'week', 'month']

/** Pixels per day, the padding around the cards and the longest span drawn, per zoom. */
const SCALE: Record<Zoom, { cap: number; day: number; pad: number }> = {
  day: { cap: 240, day: 36, pad: 4 },
  month: { cap: 3650, day: 4, pad: 20 },
  week: { cap: 730, day: 14, pad: 10 },
}

const DAY_MS = 86_400_000
const OVERDUE_COLOR = 'var(--destructive)'
/** Cards with no due day: their group and markers, apart from every status colour. */
const NO_DUE_COLOR = 'var(--muted-foreground)'
const addDays = (date: Date, n: number) => {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}
/** Whole days from `a` to `b` (both taken at midnight; DST-safe). */
const dayDiff = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY_MS)
const monthStart = (date: Date, locale: Locale) => addDays(startOfDay(date), 1 - ymd(date, locale).d)
const monthEnd = (date: Date, locale: Locale) => addDays(monthStart(addDays(monthStart(date, locale), 32), locale), -1)
/** Friday in Iran; Saturday and Sunday elsewhere. */
const isWeekend = (date: Date, locale: Locale) =>
  locale === 'fa' ? date.getDay() === 5 : date.getDay() === 0 || date.getDay() === 6

type Segment = { first: Date; key: string; len: number; start: number }

/** Runs of consecutive days that share a key (a month, a week…). */
const segments = (days: Date[], keyOf: (d: Date) => string): Segment[] => { // eslint-disable-line no-unused-vars
  const out: Segment[] = []
  days.forEach((day, i) => {
    const key = keyOf(day)
    const last = out[out.length - 1]
    if (last && last.key === key) last.len++
    else out.push({ first: day, key, len: 1, start: i })
  })
  return out
}

type GanttProps = ProjectTaskData & {
  /** May change cards' dates (every project member; the server checks too). */
  canEdit: boolean
}

type Dates = { dueDate: null | string; startDate: string }
type DragMode = 'end' | 'move' | 'start'
type Drag = { delta: number; due: null | string; id: number; mode: DragMode; start: string }

/** Whole local days later (or earlier), keeping the time of day. */
const shiftIso = (iso: string, days: number) => {
  const d = new Date(iso)
  d.setDate(d.getDate() + days)
  return d.toISOString()
}
/** What a drag does to the card's dates; only the dates it moves are sent. */
const shifted = (d: Drag, delta: number): Dates => ({
  dueDate: d.due && d.mode !== 'start' ? shiftIso(d.due, delta) : d.due,
  startDate: d.mode !== 'end' || !d.due ? shiftIso(d.start, d.mode === 'end' && !d.due ? 0 : delta) : d.start,
})
/** Resizing never turns a bar inside out: start stays on or before the due day. */
const clampDelta = (d: Drag, delta: number) => {
  if (!d.due || d.mode === 'move') return delta
  const gap = dayDiff(new Date(d.start), new Date(d.due))
  if (gap < 0) return delta // a diamond (start after due): only the due day moves, freely
  return d.mode === 'start' ? Math.min(delta, gap) : Math.max(delta, -gap)
}

/** Row heights in px, matching `ROW` and `GROUP_ROW` (borders included), for the arrows. */
const ROW_PX = 44
const GROUP_PX = 40

const ROW = 'h-11'
/** No card around the chart: it sits on the tab's page, edge to edge over the gutters. */
const BLEED = '-mx-4 [--card:var(--background)] sm:-mx-6'
const GROUP_ROW = 'h-10'
/** A status group's band: a tint of its colour, so groups stand apart from the cards in them. */
const groupBand = (c: string) => {
  return { backgroundColor: `color-mix(in oklab, ${c} 14%, var(--card))`, borderInlineStartColor: c }
}

/**
 * The project's cards on a timeline: one row per card, from its start to its due day, grouped by
 * status (cards with no due day last). Jalali months and Saturday weeks in Persian, and time runs
 * right to left there (bars use logical insets). A tap on a row opens the card.
 */
export const ProjectGantt: React.FC<GanttProps> = (props) => {
  // Drawn in the browser only: "today" and day boundaries follow the viewer's clock and time
  // zone, which the server cannot know.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  if (!now) return <div aria-busy className={cn('mt-14 h-96 animate-pulse border-t bg-card', BLEED)} />
  return <GanttChart {...props} now={now} />
}

const GanttChart: React.FC<GanttProps & { now: Date }> = ({ canEdit, now, tasks }) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const timeline = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState<Zoom>('week')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [openId, setOpenId] = useState<null | number>(null)
  const [hover, setHover] = useState<null | number>(null)
  // A group's row is two halves (name, timeline) that light up and toggle as one.
  const [hoverGroup, setHoverGroup] = useState<null | string>(null)
  const todayLine = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const nameColumn = useRef<HTMLDivElement>(null)
  // Width the timeline has on screen, so a short span still fills it.
  const [room, setRoom] = useState(0)
  useEffect(() => {
    const box = scroller.current
    if (!box) return
    const measure = () => setRoom(box.clientWidth - (nameColumn.current?.offsetWidth ?? 0))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  // The chart fills the rest of the screen (under the floating tab bar on phones, as the calendar's
  // day view does) and scrolls both ways inside it, so the page itself stays still.
  const empty = tasks.length === 0
  useLayoutEffect(() => {
    const box = scroller.current
    if (!box) return
    const measure = () => box.style.setProperty('--gantt-top', `${box.getBoundingClientRect().top + window.scrollY}px`)
    measure()
    window.addEventListener('resize', measure)
    // Whatever above it changes height (a wrapped toolbar, a banner) moves its top.
    const observer = new ResizeObserver(measure)
    observer.observe(box.closest('main') ?? document.body)
    return () => {
      window.removeEventListener('resize', measure)
      observer.disconnect()
    }
  }, [empty])

  const today = startOfDay(now)
  const scale = SCALE[zoom]

  // Groups: each status (cards with a due day), then the cards without one.
  const groups = useMemo(() => {
    const byStart = (a: ProjectTask, b: ProjectTask) =>
      a.startDate.localeCompare(b.startDate) || (a.dueDate ?? '').localeCompare(b.dueDate ?? '')
    const scheduled = tasks.filter((x) => x.dueDate)
    return [
      ...STATUSES.map((status) => ({
        color: STATUS_COLOR[status],
        key: status as string,
        label: t(STATUS_LABEL[status]),
        tasks: scheduled.filter((x) => x.status === status).sort(byStart),
      })),
      {
        color: NO_DUE_COLOR,
        key: 'none',
        label: t('gantt.noDue'),
        tasks: tasks.filter((x) => !x.dueDate).sort(byStart),
      },
    ].filter((g) => g.tasks.length)
  }, [tasks, t])

  // The days drawn: every card plus today, padded, snapped to whole weeks or months and capped
  // around today (one stray date must not stretch the chart for years).
  const days = useMemo(() => {
    const dates = [today, ...tasks.flatMap((x) => [new Date(x.startDate), ...(x.dueDate ? [new Date(x.dueDate)] : [])])]
    let from = addDays(new Date(Math.min(...dates.map((d) => d.getTime()))), -scale.pad)
    let to = addDays(new Date(Math.max(...dates.map((d) => d.getTime()))), scale.pad)
    if (dayDiff(from, to) > scale.cap) {
      from = new Date(Math.max(from.getTime(), addDays(today, -Math.round(scale.cap / 3)).getTime()))
      to = new Date(Math.min(to.getTime(), addDays(from, scale.cap).getTime()))
    }
    if (zoom === 'month') {
      from = monthStart(from, locale)
      to = monthEnd(to, locale)
    } else {
      from = weekStart(from, locale)
      to = addDays(weekStart(to, locale), 6)
    }
    const short = Math.ceil(room / scale.day) - (dayDiff(from, to) + 1)
    if (short > 0) {
      to = addDays(to, short)
      to = zoom === 'month' ? monthEnd(to, locale) : addDays(weekStart(to, locale), 6)
    }
    const count = dayDiff(from, to) + 1
    return Array.from({ length: count }, (_, i) => addDays(from, i))
  }, [tasks, zoom, locale, room, scale.cap, scale.day, scale.pad]) // eslint-disable-line react-hooks/exhaustive-deps

  const first = days[0]!
  const width = days.length * scale.day
  const indexOf = (date: Date) => dayDiff(first, date)
  const todayAt = (indexOf(today) + (now.getTime() - today.getTime()) / DAY_MS) * scale.day

  const monthKey = (d: Date) => {
    const { m, y } = ymd(d, locale)
    return `${y}-${m}`
  }
  const top = segments(days, zoom === 'month' ? (d) => String(ymd(d, locale).y) : monthKey)
  const bottom = segments(
    days,
    zoom === 'day' ? (d) => d.toDateString() : zoom === 'week' ? (d) => weekStart(d, locale).toDateString() : monthKey,
  )
  const digits = (n: number) => localizeDigits(String(n), locale)
  const topLabel = (s: Segment) => {
    const { m, y } = ymd(s.first, locale)
    return zoom === 'month' ? digits(y) : monthTitle(y, m, locale)
  }
  const bottomLabel = (s: Segment) => {
    if (zoom === 'week') return shortDay(s.first, locale)
    const { d, m } = ymd(s.first, locale)
    if (zoom === 'day') return digits(d)
    return locale === 'fa'
      ? FA_MONTHS[m - 1]
      : new Intl.DateTimeFormat('en-US', { month: 'short' }).format(s.first)
  }
  const weekdayLetter = (d: Date) => (locale === 'fa' ? FA_DAYS[(d.getDay() + 1) % 7] : EN_DAYS[d.getDay()])

  /**
   * Scrolls sideways only, so today sits mid-timeline (`scrollIntoView` would also scroll
   * vertically). Measured on screen, so it works the same right to left.
   */
  const centerToday = (behavior: ScrollBehavior = 'auto') => {
    const box = scroller.current
    const line = todayLine.current
    if (!box || !line) return
    const area = box.getBoundingClientRect()
    // The names cover part of the timeline only while the column is stuck (not on phones).
    const column = nameColumn.current
    const names = column && getComputedStyle(column).position === 'sticky' ? column.offsetWidth : 0
    const mid = dir === 'rtl' ? area.left + (area.width - names) / 2 : area.left + names + (area.width - names) / 2
    box.scrollBy({ behavior, left: line.getBoundingClientRect().left - mid })
  }
  // Today in view on open and whenever the scale changes.
  useLayoutEffect(() => centerToday(), [zoom, room > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const span = (task: ProjectTask) => {
    const start = new Date(task.startDate)
    const due = task.dueDate ? new Date(task.dueDate) : null
    return {
      due,
      // Due before start (cards made after their due day): a marker on the due day only.
      inverted: !!due && dayDiff(start, due) < 0,
      start,
    }
  }
  const progress = (task: ProjectTask) =>
    task.status === 'done' || task.completed
      ? 1
      : task.checklist.total
        ? task.checklist.done / task.checklist.total
        : 0
  const isOverdue = (task: ProjectTask) =>
    !!task.dueDate && task.status !== 'done' && !task.completed && new Date(task.dueDate) < now
  const tooltip = (raw: ProjectTask) => {
    const task = dated(raw)
    const { due, start } = span(task)
    const dates = `${t('ptasks.start')}: ${shortDay(start, locale)}${due ? ` · ${t('ptasks.due')}: ${shortDay(due, locale)}` : ''}`
    return [task.title, dates, isOverdue(task) ? t('gantt.overdue') : '', canEdit ? t('gantt.dragHint') : '']
      .filter(Boolean)
      .join('\n')
  }

  const clampIndex = (i: number) => Math.min(Math.max(i, 0), days.length - 1)

  // --- Dragging: a bar's body moves both dates, its edges move one; a dot moves the start and a
  // diamond the due day. Dates shift by whole days and keep their time of day. The layout (days
  // drawn, row order) stays on the saved dates until the save lands, so nothing jumps mid-drag.
  const [drag, setDrag] = useState<Drag | null>(null)
  const [saved, setSaved] = useState<Map<number, Dates>>(() => new Map())
  useEffect(() => setSaved(new Map()), [tasks]) // fresh data from the server replaces them
  const dragged = useRef(false)

  /** The card's dates as shown: mid-drag preview, else a save not yet back from the server. */
  const dated = (task: ProjectTask): ProjectTask => {
    if (drag?.id === task.id) return { ...task, ...shifted(drag, drag.delta) }
    const pending = saved.get(task.id)
    return pending ? { ...task, ...pending } : task
  }

  /** Days from the timeline's start (fractional) under a pointer, either direction. */
  const dayAt = (clientX: number) => {
    const box = timeline.current?.getBoundingClientRect()
    if (!box) return 0
    return (dir === 'rtl' ? box.right - clientX : clientX - box.left) / scale.day
  }

  const begin = (event: React.PointerEvent, task: ProjectTask, mode: DragMode) => {
    if (!canEdit || event.button !== 0) return
    event.stopPropagation()
    const origin = dayAt(event.clientX)
    const startX = event.clientX
    // From the dates on screen: an earlier drag's save may not be back from the server yet.
    const shown = dated(task)
    const base: Drag = { delta: 0, due: shown.dueDate, id: task.id, mode, start: shown.startDate }
    let current = base
    // A finger must hold a moment first, so a swipe still scrolls the chart.
    const touch = event.pointerType === 'touch'
    const startY = event.clientY
    let active = !touch
    if (active) setDrag(base)
    const timer = touch
      ? setTimeout(() => {
          active = true
          setDrag(base)
        }, 350)
      : undefined
    const hold = (e: TouchEvent) => active && e.cancelable && e.preventDefault()
    const move = (e: PointerEvent) => {
      if (!active) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) stop()
        return
      }
      if (Math.abs(e.clientX - startX) > 3) dragged.current = true
      const delta = clampDelta(base, Math.round(dayAt(e.clientX) - origin))
      if (delta !== current.delta) {
        current = { ...base, delta }
        setDrag(current)
      }
    }
    const stop = () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('touchmove', hold)
    }
    // The system took the pointer over (a gesture, a call): nothing is saved.
    const cancel = () => {
      stop()
      setDrag(null)
      setTimeout(() => (dragged.current = false), 0)
    }
    const up = () => {
      stop()
      setDrag(null)
      if (current.delta) void save(task, current)
      // The click that ends a drag must not also open the card.
      setTimeout(() => (dragged.current = false), 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('touchmove', hold, { passive: false })
  }

  const save = async (task: ProjectTask, d: Drag) => {
    const next = shifted(d, d.delta)
    setSaved((m) => new Map(m).set(task.id, next))
    // Only the dates this drag moved.
    const body: Partial<Dates> = {}
    if (next.startDate !== d.start) body.startDate = next.startDate
    if (next.dueDate !== d.due) body.dueDate = next.dueDate
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        body: JSON.stringify(body),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'PATCH',
      })
      const answer = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
      if (!res.ok) throw new Error(answer.errors?.[0]?.message || t('common.error'))
      router.refresh()
    } catch (err) {
      setSaved((m) => {
        const copy = new Map(m)
        copy.delete(task.id)
        return copy
      })
      toast.error(err instanceof Error ? err.message : t('common.error'))
    }
  }

  const open = (id: number) => {
    if (!dragged.current) setOpenId(id)
  }

  const handle = (task: ProjectTask, mode: 'end' | 'start') => (
    <span
      className={cn(
        'absolute inset-y-0 z-10 w-2 cursor-ew-resize touch-pan-x touch-pan-y opacity-0 transition-opacity group-hover/bar:opacity-100',
        mode === 'start' ? 'start-0 rounded-s-md' : 'end-0 rounded-e-md',
        'bg-black/25',
      )}
      onPointerDown={(e) => begin(e, task, mode)}
    />
  )

  const bar = (raw: ProjectTask) => {
    const task = dated(raw)
    const { due, inverted, start } = span(task)
    const moving = drag?.id === task.id
    const late = isOverdue(task)
    // Overdue cards turn red whatever their status, and pulse slowly.
    const color = late ? OVERDUE_COLOR : due ? STATUS_COLOR[task.status] : NO_DUE_COLOR
    const done = task.status === 'done' || task.completed
    // One day, not a span: a diamond (no due day: on its start; start after due: on its due day).
    const marker = (at: Date, mode: 'end' | 'start') => {
      const i = indexOf(at)
      if (i < 0 || i >= days.length) return null
      return (
        <span
          aria-hidden
          className={cn(
            'tb-fade absolute top-1/2 size-3 -translate-y-1/2',
            canEdit && 'cursor-grab touch-pan-x touch-pan-y select-none',
            moving && 'cursor-grabbing ring-2 ring-foreground/30',
            'rotate-45 rounded-[3px]',
            late && 'tb-overdue',
            done && 'opacity-60',
          )}
          onPointerDown={(e) => begin(e, raw, mode)}
          style={{ backgroundColor: color, insetInlineStart: i * scale.day + scale.day / 2 - 6 }}
        />
      )
    }
    if (!due) return marker(start, 'start')
    if (inverted) return marker(due, 'end')

    const from = indexOf(start)
    const to = indexOf(due)
    if (to < 0 || from >= days.length) return null
    const a = clampIndex(from)
    const b = clampIndex(to)
    const px = Math.max((b - a + 1) * scale.day, 6)
    const pct = progress(task)
    return (
      <span
        aria-hidden
        className={cn(
          'tb-grow-x group/bar absolute top-1/2 flex h-6 -translate-y-1/2 items-center overflow-hidden rounded-md text-[0.7rem] font-semibold text-white shadow-sm',
          canEdit && 'cursor-grab touch-pan-x touch-pan-y select-none',
          moving && 'cursor-grabbing shadow-md ring-2 ring-foreground/25',
          from < 0 && 'rounded-s-none',
          to >= days.length && 'rounded-e-none',
          late && 'tb-overdue',
          done && 'opacity-60',
        )}
        onPointerDown={(e) => begin(e, raw, 'move')}
        style={{ backgroundColor: color, insetInlineStart: a * scale.day, width: px }}
      >
        {/* Edges change one date; too thin a bar (month scale) only moves. */}
        {canEdit && px >= 24 && from >= 0 && handle(raw, 'start')}
        {canEdit && px >= 24 && to < days.length && handle(raw, 'end')}
        {/* What is left to do reads lighter than what is done. */}
        {pct < 1 && (
          <span
            className="absolute inset-y-0 end-0 bg-white/40 dark:bg-black/35"
            style={{ width: `${(1 - pct) * 100}%` }}
          />
        )}
        {px >= 72 && (
          <span className="relative truncate px-2 drop-shadow-sm" dir={dir}>
            {task.title}
          </span>
        )}
      </span>
    )
  }

  // --- Dependency arrows: from the end of each card a card waits for to that card's start.
  const arrowId = useId()
  const arrows = (() => {
    // Where each visible row sits (collapsed groups hide theirs).
    const rowY = new Map<number, number>()
    let y = 0
    for (const g of groups) {
      y += GROUP_PX
      if (collapsed.has(g.key)) continue
      for (const task of g.tasks) {
        rowY.set(task.id, y + ROW_PX / 2)
        y += ROW_PX
      }
    }
    const byId = new Map(tasks.map((task) => [task.id, dated(task)]))
    const clampX = (x: number) => Math.min(Math.max(x, 0), width)
    // Logical x (from the timeline's start) of a card's two ends as drawn.
    const ends = (task: ProjectTask) => {
      const { due, inverted, start } = span(task)
      if (!due || inverted) {
        const mid = (indexOf(due && inverted ? due : start) + 0.5) * scale.day
        return { from: clampX(mid - 7), to: clampX(mid + 7) }
      }
      return { from: clampX(indexOf(start) * scale.day), to: clampX((indexOf(due) + 1) * scale.day) }
    }
    const lines: { conflict: boolean; d: string; key: string }[] = []
    for (const task of tasks) {
      const y2 = rowY.get(task.id)
      if (y2 === undefined) continue
      const next = byId.get(task.id)!
      for (const depId of task.dependsOn) {
        const dep = byId.get(depId)
        const y1 = rowY.get(depId)
        if (!dep || y1 === undefined) continue // archived, or in a collapsed group
        const x1 = ends(dep).to
        const x2 = ends(next).from
        // Waits for a card that is not due yet by the time it starts.
        const depEnd = dep.dueDate ?? dep.startDate
        const conflict = dayDiff(new Date(depEnd), new Date(next.startDate)) < 0
        const down = y2 > y1 ? 1 : -1
        const d =
          x2 - x1 >= 16
            ? `M${x1} ${y1} H${x1 + 8} V${y2} H${x2 - 2}`
            : // Not enough room: step past the bar, along the row boundary, and back.
              `M${x1} ${y1} H${x1 + 8} V${y2 - (down * ROW_PX) / 2} H${x2 - 10} V${y2} H${x2 - 2}`
        lines.push({ conflict, d, key: `${depId}-${task.id}` })
      }
    }
    return { height: y, lines }
  })()

  const legend = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground max-sm:hidden">
      {STATUSES.map((s: TaskStatus) => (
        <span key={s} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rotate-45 rounded-[2px]" style={{ backgroundColor: STATUS_COLOR[s] }} />
          {t(STATUS_LABEL[s])}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-2 rotate-45 rounded-[2px]" style={{ backgroundColor: NO_DUE_COLOR }} />
        {t('gantt.noDue')}
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-2 rotate-45 rounded-[2px]" style={{ backgroundColor: OVERDUE_COLOR }} />
        {t('gantt.overdue')}
      </span>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {legend}
        <div className="flex items-center gap-2">
          <button data-shortcut="today"
            className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => centerToday('smooth')}
            type="button"
          >
            <Crosshair aria-hidden className="size-4" />
            {t('gantt.today')}
          </button>
          <div aria-label={t('gantt.zoom')} className="flex rounded-xl bg-muted p-1" role="group">
            {ZOOMS.map((z) => (
              <button data-shortcut="view"
                key={z}
                aria-pressed={zoom === z}
                className={cn(
                  'min-h-8 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors',
                  zoom === z ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
                onClick={() => setZoom(z)}
                type="button"
              >
                {t(`gantt.zoom.${z}` as MessageKey)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {tasks.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {t('gantt.empty')}
        </p>
      ) : (
        <div
          ref={scroller}
          className={cn(
            'relative -mb-32 h-[calc(100dvh-var(--gantt-top,15rem))] min-h-64 overflow-auto border-t bg-card',
            BLEED,
          )}
          dir={dir}
        >
          {/* The space below keeps the last rows clear of the tab bar and the + button. */}
          <div className="flex w-max min-w-full pb-32 lg:pb-24">
            {/* Card titles: stay put while the timeline scrolls sideways; on phones they scroll with it. */}
            <div ref={nameColumn} className="relative z-20 w-40 shrink-0 border-e bg-card sm:sticky sm:start-0 sm:w-64">
              <div className="sticky top-0 z-10 flex h-16 items-end border-b bg-card px-3 pb-2 text-xs font-semibold text-muted-foreground">
                {t('gantt.cards')}
              </div>
              {groups.map((g) => (
                <React.Fragment key={g.key}>
                  <button
                    aria-expanded={!collapsed.has(g.key)}
                    className={cn(
                      GROUP_ROW,
                      // 1px over the column's edge, so no line splits the row in two.
                      'relative -me-px flex w-[calc(100%+1px)] cursor-pointer items-center gap-2 border-y border-s-4 px-2.5 text-start text-sm font-semibold transition-[filter]',
                      hoverGroup === g.key && 'brightness-95 dark:brightness-125',
                    )}
                    onClick={() => toggle(g.key)}
                    onMouseEnter={() => setHoverGroup(g.key)}
                    onMouseLeave={() => setHoverGroup(null)}
                    style={groupBand(g.color)}
                    type="button"
                  >
                    <ChevronDown
                      aria-hidden
                      className={cn('size-4 shrink-0 text-muted-foreground transition-transform', collapsed.has(g.key) && (dir === 'rtl' ? 'rotate-90' : '-rotate-90'))}
                    />
                    <span aria-hidden className="size-2 shrink-0 rotate-45 rounded-[2px]" style={{ backgroundColor: g.color }} />
                    <span className="truncate">{g.label}</span>
                    <span className="ms-auto grid h-5 min-w-5 place-items-center rounded-full bg-background/80 px-1.5 text-[0.7rem] font-medium text-muted-foreground">
                      {digits(g.tasks.length)}
                    </span>
                  </button>
                  {!collapsed.has(g.key) &&
                    g.tasks.map((task) => (
                      <button
                        key={task.id}
                        className={cn(
                          ROW,
                          'tb-fade',
                          // Indented under their group's header.
                          'flex w-full cursor-pointer items-center gap-2 border-b ps-9 pe-3 text-start text-sm transition-colors',
                          hover === task.id ? 'bg-muted/60' : 'hover:bg-muted/60',
                        )}
                        onClick={() => open(task.id)}
                        onMouseEnter={() => setHover(task.id)}
                        onMouseLeave={() => setHover(null)}
                        title={tooltip(task)}
                        type="button"
                      >
                        <span
                          className={cn('min-w-0 flex-1 truncate', (task.status === 'done' || task.completed) && 'text-muted-foreground line-through decoration-foreground/30')}
                          dir="auto"
                        >
                          {task.title}
                        </span>
                      </button>
                    ))}
                </React.Fragment>
              ))}
            </div>

            {/* The timeline. */}
            <div ref={timeline} className="relative shrink-0" style={{ width }}>
              <div className="sticky top-0 z-10 h-16 border-b bg-card">
                <div className="relative h-8 border-b">
                  {top.map((s) => (
                    <div
                      key={s.key}
                      className="absolute inset-y-0 flex items-center overflow-hidden border-s px-2 text-xs font-medium whitespace-nowrap"
                      style={{ insetInlineStart: s.start * scale.day, width: s.len * scale.day }}
                    >
                      {topLabel(s)}
                    </div>
                  ))}
                </div>
                <div className="relative h-8">
                  {bottom.map((s) => {
                    const isToday = zoom === 'day' && s.first.getTime() === today.getTime()
                    return (
                      <div
                        key={s.key}
                        className={cn(
                          'absolute inset-y-0 flex items-center overflow-hidden border-s text-[0.7rem] whitespace-nowrap text-muted-foreground',
                          zoom === 'day' ? 'flex-col justify-center gap-0 leading-tight' : 'px-1.5',
                          zoom === 'day' && isWeekend(s.first, locale) && 'bg-muted/50',
                        )}
                        style={{ insetInlineStart: s.start * scale.day, width: s.len * scale.day }}
                        title={formatTitle(s.first, locale)}
                      >
                        {zoom === 'day' && <span className="text-[0.6rem] opacity-70">{weekdayLetter(s.first)}</span>}
                        <span className={cn(isToday && 'rounded-full bg-primary px-1 font-medium text-primary-foreground')}>
                          {bottomLabel(s)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="relative">
                {/* Grid: a line per day, week or month; weekends shaded. */}
                <div aria-hidden className="pointer-events-none absolute inset-0">
                  {bottom.map((s) => (
                    <div
                      key={s.key}
                      className="absolute inset-y-0 border-s border-border/60"
                      style={{ insetInlineStart: s.start * scale.day, width: s.len * scale.day }}
                    />
                  ))}
                  {zoom !== 'month' &&
                    days.map((d, i) =>
                      isWeekend(d, locale) ? (
                        <div
                          key={i}
                          className="absolute inset-y-0 bg-muted/40"
                          style={{ insetInlineStart: i * scale.day, width: scale.day }}
                        />
                      ) : null,
                    )}
                  <div
                    ref={todayLine}
                    className="absolute inset-y-0 z-[5] w-0.5 bg-primary/70"
                    style={{ insetInlineStart: todayAt }}
                  />
                </div>

                {groups.map((g) => (
                  <React.Fragment key={g.key}>
                    <div
                      aria-hidden // the name half is the real button
                      className={cn(
                        GROUP_ROW,
                        'relative cursor-pointer border-y transition-[filter]',
                        hoverGroup === g.key && 'brightness-95 dark:brightness-125',
                      )}
                      onClick={() => toggle(g.key)}
                      onMouseEnter={() => setHoverGroup(g.key)}
                      onMouseLeave={() => setHoverGroup(null)}
                      style={{ ...groupBand(g.color), borderInlineStartColor: undefined }}
                    />
                    {!collapsed.has(g.key) &&
                      g.tasks.map((task) => (
                        <div
                          key={task.id}
                          className={cn(ROW, 'tb-fade relative cursor-pointer border-b transition-colors', hover === task.id && 'bg-muted/60')}
                          onClick={() => open(task.id)}
                          onMouseEnter={() => setHover(task.id)}
                          onMouseLeave={() => setHover(null)}
                          title={tooltip(task)}
                        >
                          {bar(task)}
                        </div>
                      ))}
                  </React.Fragment>
                ))}

                {/* Drawn left to right; mirrored as a whole for right-to-left. */}
                {arrows.lines.length > 0 && (
                  <svg
                    aria-hidden
                    className="tb-fade-late pointer-events-none absolute start-0 top-0 overflow-visible rtl:-scale-x-100"
                    height={arrows.height}
                    width={width}
                  >
                    <defs>
                      {(['ok', 'bad'] as const).map((kind) => (
                        <marker
                          key={kind}
                          id={`${arrowId}-${kind}`}
                          markerHeight="6"
                          markerWidth="6"
                          orient="auto"
                          refX="5"
                          refY="3"
                        >
                          <path
                            d="M0 0 L6 3 L0 6 z"
                            fill={kind === 'bad' ? OVERDUE_COLOR : 'var(--muted-foreground)'}
                          />
                        </marker>
                      ))}
                    </defs>
                    {arrows.lines.map((line) => (
                      <path
                        key={line.key}
                        d={line.d}
                        fill="none"
                        markerEnd={`url(#${arrowId}-${line.conflict ? 'bad' : 'ok'})`}
                        stroke={line.conflict ? OVERDUE_COLOR : 'var(--muted-foreground)'}
                        strokeDasharray={line.conflict ? '4 3' : undefined}
                        strokeLinejoin="round"
                        strokeOpacity={line.conflict ? 0.9 : 0.55}
                        strokeWidth="1.5"
                      />
                    ))}
                  </svg>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {openId !== null && <CardLauncher onClose={() => setOpenId(null)} taskId={openId} />}
    </div>
  )
}

/** The full day under a header cell, for its tooltip. */
const formatTitle = (date: Date, locale: Locale) => {
  const { d, m, y } = ymd(date, locale)
  return locale === 'fa'
    ? `${localizeDigits(String(d), locale)} ${FA_MONTHS[m - 1]} ${localizeDigits(String(y), locale)}`
    : date.toDateString()
}
