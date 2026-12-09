'use client'

import { ChevronDown, Crosshair } from 'lucide-react'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { localizeDigits } from '@/lib/i18n/digits'
import type { Locale, MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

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
const OVERDUE_COLOR = '#ef4444'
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

const ROW = 'h-11'
const GROUP_ROW = 'h-9'

/**
 * The project's cards on a timeline: one row per card, from its start to its due day, grouped by
 * status (cards with no due day last). Jalali months and Saturday weeks in Persian, and time runs
 * right to left there (bars use logical insets). A tap on a row opens the card.
 */
export const ProjectGantt: React.FC<ProjectTaskData> = (props) => {
  // Drawn in the browser only: "today" and day boundaries follow the viewer's clock and time
  // zone, which the server cannot know.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  if (!now) return <div aria-busy className="mt-14 h-96 animate-pulse rounded-2xl border bg-card" />
  return <GanttChart {...props} now={now} />
}

const GanttChart: React.FC<ProjectTaskData & { now: Date }> = ({ members, now, tasks }) => {
  const { dir, locale, t } = useI18n()
  const [zoom, setZoom] = useState<Zoom>('week')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [openId, setOpenId] = useState<null | number>(null)
  const [hover, setHover] = useState<null | number>(null)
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

  const today = startOfDay(now)
  const scale = SCALE[zoom]
  const people = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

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
        color: null,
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
    const names = nameColumn.current?.offsetWidth ?? 0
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
  const tooltip = (task: ProjectTask) => {
    const { due, start } = span(task)
    const dates = `${t('ptasks.start')}: ${shortDay(start, locale)}${due ? ` · ${t('ptasks.due')}: ${shortDay(due, locale)}` : ''}`
    return [task.title, dates, isOverdue(task) ? t('gantt.overdue') : ''].filter(Boolean).join('\n')
  }

  const clampIndex = (i: number) => Math.min(Math.max(i, 0), days.length - 1)

  const bar = (task: ProjectTask) => {
    const { due, inverted, start } = span(task)
    const late = isOverdue(task)
    // Overdue cards turn red whatever their status, and pulse slowly.
    const color = late ? OVERDUE_COLOR : STATUS_COLOR[task.status]
    const done = task.status === 'done' || task.completed
    const marker = (at: Date, round: boolean) => {
      const i = indexOf(at)
      if (i < 0 || i >= days.length) return null
      return (
        <span
          aria-hidden
          className={cn(
            'absolute top-1/2 size-3 -translate-y-1/2',
            round ? 'rounded-full' : 'rotate-45 rounded-[3px]',
            late && 'tb-overdue',
            done && 'opacity-60',
          )}
          style={{ backgroundColor: color, insetInlineStart: i * scale.day + scale.day / 2 - 6 }}
        />
      )
    }
    if (!due) return marker(start, true)
    if (inverted) return marker(due, false)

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
          'absolute top-1/2 flex h-6 -translate-y-1/2 items-center overflow-hidden rounded-md text-[0.7rem] font-semibold text-white shadow-sm',
          from < 0 && 'rounded-s-none',
          to >= days.length && 'rounded-e-none',
          late && 'tb-overdue',
          done && 'opacity-60',
        )}
        style={{ backgroundColor: color, insetInlineStart: a * scale.day, width: px }}
      >
        {/* What is left to do reads lighter than what is done. */}
        {pct < 1 && (
          <span
            className="absolute inset-y-0 end-0 bg-white/40 dark:bg-black/35"
            style={{ width: `${(1 - pct) * 100}%` }}
          />
        )}
        {px >= 72 && (
          <span className="relative truncate px-2 drop-shadow-sm" dir="auto">
            {task.title}
          </span>
        )}
      </span>
    )
  }

  const legend = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {STATUSES.map((s: TaskStatus) => (
        <span key={s} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm" style={{ backgroundColor: STATUS_COLOR[s] }} />
          {t(STATUS_LABEL[s])}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-sm" style={{ backgroundColor: OVERDUE_COLOR }} />
        {t('gantt.overdue')}
      </span>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {legend}
        <div className="flex items-center gap-2">
          <button
            className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => centerToday('smooth')}
            type="button"
          >
            <Crosshair aria-hidden className="size-4" />
            {t('gantt.today')}
          </button>
          <div aria-label={t('gantt.zoom')} className="flex rounded-xl bg-muted p-1" role="group">
            {ZOOMS.map((z) => (
              <button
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
          className="relative max-h-[calc(100dvh-15rem)] min-h-64 overflow-auto rounded-2xl border bg-card"
          dir={dir}
        >
          <div className="flex w-max min-w-full">
            {/* Card titles: stay put while the timeline scrolls sideways. */}
            <div ref={nameColumn} className="sticky start-0 z-20 w-40 shrink-0 border-e bg-card sm:w-64">
              <div className="sticky top-0 z-10 flex h-16 items-end border-b bg-card px-3 pb-2 text-xs font-semibold text-muted-foreground">
                {t('gantt.cards')}
              </div>
              {groups.map((g) => (
                <React.Fragment key={g.key}>
                  <button
                    aria-expanded={!collapsed.has(g.key)}
                    className={cn(GROUP_ROW, 'flex w-full cursor-pointer items-center gap-2 border-b bg-muted/40 px-3 text-start text-xs font-bold hover:bg-muted')}
                    onClick={() => toggle(g.key)}
                    type="button"
                  >
                    <ChevronDown
                      aria-hidden
                      className={cn('size-4 shrink-0 text-muted-foreground transition-transform', collapsed.has(g.key) && (dir === 'rtl' ? 'rotate-90' : '-rotate-90'))}
                    />
                    {g.color ? (
                      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: g.color }} />
                    ) : null}
                    <span className="truncate">{g.label}</span>
                    <span className="ms-auto font-medium text-muted-foreground">{digits(g.tasks.length)}</span>
                  </button>
                  {!collapsed.has(g.key) &&
                    g.tasks.map((task) => (
                      <button
                        key={task.id}
                        className={cn(
                          ROW,
                          'flex w-full cursor-pointer items-center gap-2 border-b px-3 text-start text-sm transition-colors',
                          hover === task.id ? 'bg-muted/60' : 'hover:bg-muted/60',
                        )}
                        onClick={() => setOpenId(task.id)}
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
                        <span className="hidden shrink-0 -space-x-1.5 sm:flex rtl:space-x-reverse">
                          {task.assignees.slice(0, 3).map((id) => {
                            const m = people.get(id)
                            return m ? (
                              <Avatar key={id} className="size-6 rounded-full ring-2 ring-card" id={m.id} name={m.display} src={m.avatarUrl} />
                            ) : null
                          })}
                        </span>
                      </button>
                    ))}
                </React.Fragment>
              ))}
            </div>

            {/* The timeline. */}
            <div className="relative shrink-0" style={{ width }}>
              <div className="sticky top-0 z-10 h-16 border-b bg-card">
                <div className="relative h-8 border-b">
                  {top.map((s) => (
                    <div
                      key={s.key}
                      className="absolute inset-y-0 flex items-center overflow-hidden border-s px-2 text-xs font-bold whitespace-nowrap"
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
                        <span className={cn(isToday && 'rounded-full bg-primary px-1 font-bold text-primary-foreground')}>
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
                    <div className={cn(GROUP_ROW, 'border-b bg-muted/40')} />
                    {!collapsed.has(g.key) &&
                      g.tasks.map((task) => (
                        <div
                          key={task.id}
                          className={cn(ROW, 'relative cursor-pointer border-b transition-colors', hover === task.id && 'bg-muted/60')}
                          onClick={() => setOpenId(task.id)}
                          onMouseEnter={() => setHover(task.id)}
                          onMouseLeave={() => setHover(null)}
                          title={tooltip(task)}
                        >
                          {bar(task)}
                        </div>
                      ))}
                  </React.Fragment>
                ))}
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
