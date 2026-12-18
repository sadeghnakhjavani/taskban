'use client'

import { CalendarCheck, ChevronLeft, ChevronRight, List } from 'lucide-react'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import {
  EN_DAYS,
  FA_DAYS,
  FA_MONTHS,
  formatTime,
  startOfDay,
  weekStart,
  ymd,
} from '@/components/board/DuePicker'
import { Button } from '@/components/ui/button'
import { dayKey, monthGrid, shiftDays } from '@/lib/calendar'
import { localizeDigits } from '@/lib/i18n/digits'
import type { Locale } from '@/lib/i18n/messages'
import { FA_MONTHS_LATIN } from '@/lib/recurrence'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { byDay, type CalItem, CalChip, KIND_STYLE } from './CalendarViews'
import { DateJump, dateOf } from './DateJump'

export type CalRange = 'day' | 'month' | 'schedule' | 'week' | 'year'
export type CalMode = 'calendar' | 'tasks'

const RANGES: CalRange[] = ['day', 'week', 'month', 'year']
/** One key per range, as in Google Calendar. */
const RANGE_KEY: Record<CalRange, { code: string; label: string }> = {
  day: { code: 'KeyD', label: 'D' },
  month: { code: 'KeyM', label: 'M' },
  schedule: { code: 'KeyA', label: 'A' },
  week: { code: 'KeyW', label: 'W' },
  year: { code: 'KeyY', label: 'Y' },
}

/** The Persian panel names the ranges by their first letters; the keys stay D, W, M, Y. */
const FA_RANGE_LABEL: Partial<Record<CalRange, string>> = {
  day: 'ر',
  month: 'م',
  week: 'ه',
  year: 'س',
}

const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName))

const SEG_BASE =
  'grid h-full min-w-9 cursor-pointer place-items-center px-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-sm:flex-1 max-sm:px-0'
const SEG_ON = 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary'

/**
 * The range switch: D W M Y and the list of everything, one segment each, with their
 * keys as in Google Calendar, and a separate button that jumps to today. Hidden buttons keep
 * `V` cycling through the ranges.
 */
export const RangeSwitch: React.FC<{
  mode: CalMode
  onMode: (mode: CalMode) => void
  onRange: (range: CalRange) => void
  onToday: () => void
  range: CalRange
}> = ({ mode, onMode, onRange, onToday, range }) => {
  const { locale, t } = useI18n()
  const rangeLabel = (r: CalRange) => (locale === 'fa' && FA_RANGE_LABEL[r]) || RANGE_KEY[r].label
  const pick = React.useCallback(
    (next: CalRange) => {
      onMode('calendar')
      onRange(next)
    },
    [onMode, onRange],
  )
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || editable(e.target)) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      const found = RANGES.find((r) => RANGE_KEY[r].code === e.code)
      if (!found) return
      e.preventDefault()
      pick(found)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pick])
  return (
    <>
      {/* "Current" is an action, not a view, so it stands apart from the switch. */}
      <button
        aria-label={t('gantt.today')}
        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border bg-card hover:bg-muted"
        data-shortcut="today"
        onClick={onToday}
        title={t('gantt.today')}
        type="button"
      >
        <CalendarCheck aria-hidden className="size-4" />
      </button>
      <div
        className="flex h-9 overflow-hidden rounded-full border bg-card max-sm:min-w-0 max-sm:flex-1"
        dir="ltr"
        role="group"
      >
        {RANGES.map((r) => (
          <button
            aria-label={t(`calendar.range.${r}`)}
            aria-pressed={mode === 'calendar' && r === range}
            className={cn(SEG_BASE, 'border-e', mode === 'calendar' && r === range && SEG_ON)}
            data-shortcut="view"
            key={r}
            onClick={() => pick(r)}
            title={`${t(`calendar.range.${r}`)} (${rangeLabel(r)})`}
            type="button"
          >
            {rangeLabel(r)}
          </button>
        ))}
        <button
          aria-label={t('calendar.mode.tasks')}
          aria-pressed={mode === 'tasks'}
          className={cn(SEG_BASE, mode === 'tasks' && SEG_ON)}
          onClick={() => onMode('tasks')}
          title={t('calendar.mode.tasks')}
          type="button"
        >
          <List aria-hidden className="size-[1.125rem]" />
        </button>
      </div>
    </>
  )
}

/** The current time, refreshed every minute (for the red "now" line). */
const useNow = (start: Date) => {
  const [now, setNow] = useState(start)
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes()
const otherLocale = (locale: Locale): Locale => (locale === 'fa' ? 'en' : 'fa')

/** "آذر ۲۳" / "DEC 14": a day in the other calendar, for the small second line. */
const secondDate = (day: Date, locale: Locale) => {
  const other = otherLocale(locale)
  const { d, m } = ymd(day, other)
  return other === 'fa'
    ? `${FA_MONTHS_LATIN[m - 1]} ${d}`.toUpperCase()
    : new Intl.DateTimeFormat('fa-IR-u-ca-gregory', { day: 'numeric', month: 'long' }).format(day)
}

/** How long an item lasts on a time grid: its end, else 30 minutes (task) or an hour. */
const spanOf = (item: CalItem) => {
  const start = new Date(item.start)
  const end = item.end ? new Date(item.end) : null
  const fallback = new Date(start.getTime() + (item.kind === 'task' ? 30 : 60) * 60_000)
  return { end: end && end > start ? end : fallback, start }
}

/** The colours an item wears: its calendar's colour, else its kind's. */
const blockStyle = (item: CalItem): { className: string; style?: React.CSSProperties } =>
  item.color
    ? {
        className: 'text-foreground',
        style: {
          backgroundColor: `color-mix(in oklch, ${item.color} 32%, var(--card))`,
          borderColor: item.color,
        },
      }
    : { className: KIND_STYLE[item.kind].chip }

type Placed = { col: number; cols: number; end: number; item: CalItem; start: number }

/** Side-by-side columns for items that overlap on one day, like Google's. */
const placeDay = (items: CalItem[], day: Date): Placed[] => {
  const dayStart = day.getTime()
  const dayEnd = shiftDays(day, 1).getTime()
  const spans = items
    .map((item) => {
      const { end, start } = spanOf(item)
      return { end: end.getTime(), item, start: start.getTime() }
    })
    .filter((s) => s.start < dayEnd && s.end > dayStart)
    .map((s) => ({
      ...s,
      end: (Math.min(s.end, dayEnd) - dayStart) / 60_000,
      start: (Math.max(s.start, dayStart) - dayStart) / 60_000,
    }))
    .sort((a, b) => a.start - b.start || b.end - a.end)
  const out: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = -1
  const close = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1))
    for (const p of cluster) p.cols = cols
    cluster = []
  }
  for (const s of spans) {
    // At least 20 minutes tall, so a short item stays readable.
    const end = Math.max(s.end, s.start + 20)
    if (s.start >= clusterEnd) {
      close()
      clusterEnd = -1
    }
    const used = cluster.filter((p) => p.end > s.start).map((p) => p.col)
    let col = 0
    while (used.includes(col)) col++
    const placed = { col, cols: 1, end, item: s.item, start: s.start }
    cluster.push(placed)
    out.push(placed)
    clusterEnd = Math.max(clusterEnd, end)
  }
  close()
  return out
}

const HOUR = 48

/** What scrolls `el`: its nearest scrolling ancestor (phones), else the page (desktop). */
const scrollerOf = (el: HTMLElement): HTMLElement => {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/**
 * Day or week: an all-day row, then the hours with each item as a block and a red "now" line.
 * All 24 hours are laid out and the page scrolls; the days stay pinned under the toolbar, whose
 * height `RangeView` gives in `--cal-top`.
 */
export const TimeGrid: React.FC<{
  days: Date[]
  items: CalItem[]
  now: Date
  /** A press on an empty hour: create something then. */
  onSlot?: (at: Date) => void
}> = ({ days, items, now: start, onSlot }) => {
  const { locale, t } = useI18n()
  const now = useNow(start)
  const today = startOfDay(now)
  const head = useRef<HTMLDivElement>(null)
  const hours = useRef<HTMLDivElement>(null)
  const hour = HOUR
  // Dragging a block moves it (time by 15 minutes, day by column); its bottom edge resizes it.
  const [drag, setDrag] = useState<{
    dDay: number
    dMin: number
    key: string
    mode: 'move' | 'resize'
  } | null>(null)
  const suppressClick = useRef(false)
  const shifted = (item: CalItem, d: NonNullable<typeof drag>) => {
    const { end, start } = spanOf(item)
    const at = (date: Date, minutes: number, dayDelta: number) => {
      const out = new Date(date)
      out.setDate(out.getDate() + dayDelta)
      out.setMinutes(out.getMinutes() + minutes)
      return out
    }
    if (d.mode === 'resize') {
      const to = at(end, d.dMin, 0)
      const floor = at(start, 15, 0)
      return { end: to < floor ? floor : to, start }
    }
    return {
      end: item.end ? at(end, d.dMin, d.dDay) : null,
      start: at(start, d.dMin, d.dDay),
    }
  }
  const allDay = useMemo(() => byDay(items.filter((i) => i.allDay)), [items])
  const timed = useMemo(() => {
    const list = items.filter((i) => !i.allDay)
    if (!drag) return list
    return list.map((item) => {
      if (item.key !== drag.key) return item
      const to = shifted(item, drag)
      return { ...item, end: to.end?.toISOString() ?? item.end, start: to.start.toISOString() }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, drag])
  const begin = (e: React.PointerEvent, item: CalItem, mode: 'move' | 'resize') => {
    const grid = hours.current
    if (!item.onMove || e.button !== 0 || !grid) return
    if (mode === 'resize') e.stopPropagation()
    const touch = e.pointerType === 'touch'
    const [sx, sy] = [e.clientX, e.clientY]
    const columns = [...grid.querySelectorAll<HTMLElement>('[data-daycol]')]
    const width = columns[0]?.getBoundingClientRect().width || 1
    const sign = getComputedStyle(grid).direction === 'rtl' ? -1 : 1
    let active = !touch
    let moved = false
    let last: NonNullable<typeof drag> | null = null
    // A finger must hold a moment first, so a swipe still scrolls.
    const timer = touch ? setTimeout(() => (active = true), 350) : undefined
    const hold = (ev: TouchEvent) => active && ev.cancelable && ev.preventDefault()
    const stop = () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('touchmove', hold)
    }
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx
      const dy = ev.clientY - sy
      if (!active) {
        if (Math.hypot(dx, dy) > 8) stop()
        return
      }
      if (!moved && Math.hypot(dx, dy) < 5) return
      moved = true
      const index = days.findIndex((d) => dayKey(d) === dayKey(spanOf(item).start))
      const dDay =
        mode === 'resize' || index < 0 || days.length < 2
          ? 0
          : Math.min(Math.max(index + Math.round((dx * sign) / width), 0), days.length - 1) - index
      last = { dDay, dMin: Math.round((dy / hour) * 4) * 15, key: item.key, mode }
      setDrag(last)
    }
    const cancel = () => {
      stop()
      setDrag(null)
    }
    const up = () => {
      stop()
      setDrag(null)
      if (!moved || !last) return
      suppressClick.current = true
      setTimeout(() => (suppressClick.current = false), 0)
      if (!last.dDay && !last.dMin) return
      const to = shifted(item, last)
      item.onMove?.({ end: to.end?.toISOString() ?? null, start: to.start.toISOString() })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('touchmove', hold, { passive: false })
  }
  const showsToday = days.some((d) => dayKey(d) === dayKey(today))
  const daysKey = days.map(dayKey).join()
  // Open at the current hour (today) or the morning, as Google does.
  useEffect(() => {
    if (!head.current || !hours.current) return
    const el = scrollerOf(hours.current)
    const startHour = showsToday ? minutesOf(new Date()) / 60 - 1.5 : 7
    if (startHour <= 0) {
      el.scrollTop = 0
      return
    }
    const top = el === document.scrollingElement ? 0 : el.getBoundingClientRect().top
    const pinned = (parseFloat(getComputedStyle(head.current).top) || 0) + head.current.offsetHeight
    el.scrollTop += hours.current.getBoundingClientRect().top + startHour * HOUR - top - pinned
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daysKey, showsToday])
  const digits = (n: number) => localizeDigits(String(n), locale)
  const cols = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }
  const weekday = (day: Date) =>
    locale === 'fa'
      ? new Intl.DateTimeFormat('fa-IR', { weekday: 'short' }).format(day)
      : new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(day).toUpperCase()
  const hasAllDay = days.some((d) => allDay.has(dayKey(d)))
  const zone = useMemo(() => {
    const offset = -new Date().getTimezoneOffset()
    const h = Math.floor(Math.abs(offset) / 60)
    const m = Math.abs(offset) % 60
    return localizeDigits(
      `GMT${offset < 0 ? '−' : '+'}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`,
      locale,
    )
  }, [locale])

  return (
    // Phones: edge to edge, over the page's own gutters.
    <div className="flex flex-1 flex-col max-lg:-mx-4 sm:max-lg:-mx-6 lg:min-h-0 lg:overflow-y-auto">
      <div className="sticky top-[var(--cal-top,0px)] z-20 border-b bg-background lg:top-0" ref={head}>
        {/* One day is already named in the toolbar's title. */}
        {days.length > 1 && (
          <div className="grid" style={cols}>
            <span />
            {days.map((day) => {
              const isToday = dayKey(day) === dayKey(today)
              return (
                <div className="flex flex-col items-center gap-0.5 py-2" key={dayKey(day)}>
                  <span
                    className={cn(
                      'text-[0.6875rem] font-semibold text-muted-foreground',
                      isToday && 'text-primary',
                    )}
                  >
                    {weekday(day)}
                  </span>
                  <span
                    className={cn(
                      'grid size-11 place-items-center rounded-full leading-none max-sm:size-9',
                      isToday ? 'bg-primary text-primary-foreground' : 'text-foreground',
                    )}
                  >
                    <span className="flex flex-col items-center gap-0.5">
                      <span className="text-lg font-semibold max-sm:text-base">
                        {digits(ymd(day, locale).d)}
                      </span>
                      <span
                        className={cn(
                          'text-[0.625rem] opacity-70',
                          days.length > 3 && 'max-sm:hidden',
                        )}
                      >
                        {localizeDigits(String(ymd(day, otherLocale(locale)).d), locale)}
                      </span>
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        )}
        {hasAllDay && (
          <div className="grid border-t" style={cols}>
            <span className="self-center px-1 text-center text-[0.625rem] text-muted-foreground">
              {t('calendar.allDay')}
            </span>
            {days.map((day) => (
              <div
                className="flex min-w-0 flex-col gap-0.5 border-s border-border/60 p-0.5"
                key={dayKey(day)}
              >
                {(allDay.get(dayKey(day)) ?? []).map((item) => (
                  <CalChip item={item} key={item.key} />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      {/* The space below keeps the last hours clear of the phones' tab bar. */}
      <div className="max-lg:pb-32" ref={hours}>
        <div className="relative grid" style={{ ...cols, height: 24 * hour }}>
          <div className="relative">
            <span className="absolute inset-x-0 top-1 text-center text-[0.5625rem] text-muted-foreground">
              {zone}
            </span>
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span
                className="absolute inset-x-0 -translate-y-1/2 text-center text-[0.6875rem] text-muted-foreground tabular-nums"
                key={h}
                style={{ top: h * hour }}
              >
                {formatTime(h * 60, locale)}
              </span>
            ))}
          </div>
          {days.map((day) => {
            const isToday = dayKey(day) === dayKey(today)
            return (
              <div
                className="relative border-s border-border/60"
                data-daycol
                key={dayKey(day)}
                style={{
                  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${hour - 1}px, color-mix(in oklch, var(--border) 60%, transparent) ${hour - 1}px, color-mix(in oklch, var(--border) 60%, transparent) ${hour}px)`,
                }}
              >
                {onSlot && (
                  <button
                    aria-label={t('common.add')}
                    className="absolute inset-0 cursor-pointer"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect()
                      const minutes = Math.floor(((e.clientY - rect.top) / hour) * 2) * 30
                      const at = new Date(day)
                      at.setMinutes(Math.min(Math.max(minutes, 0), 23 * 60 + 30))
                      onSlot(at)
                    }}
                    tabIndex={-1}
                    type="button"
                  />
                )}
                {placeDay(timed, day).map(({ col, cols: n, end, item, start: from }) => {
                  const look = blockStyle(item)
                  const isTask = item.kind === 'task'
                  // A task keeps a fixed height at its due time; the block looks like a meeting's.
                  const height = isTask ? 48 : ((end - from) / 60) * hour - 2
                  const { end: realEnd, start: realStart } = spanOf(item)
                  return (
                    <button
                      className={cn(
                        'absolute flex cursor-pointer overflow-hidden text-start text-xs leading-tight shadow-xs transition-[filter] hover:brightness-110',
                        'flex-col rounded-md border-s-[3px] px-1.5 py-0.5',
                        item.onMove && 'touch-pan-y select-none',
                        drag?.key === item.key && 'z-20 cursor-grabbing shadow-lg brightness-105',
                        look.className,
                        item.planned && 'opacity-60',
                        item.done && 'opacity-60',
                      )}
                      key={item.key}
                      onClick={() => !suppressClick.current && item.onOpen?.()}
                      onPointerDown={(e) => begin(e, item, 'move')}
                      style={{
                        ...look.style,
                        height,
                        insetInlineStart: `calc(${(col / n) * 100}% + 1px)`,
                        top: (from / 60) * hour + 1,
                        width: `calc(${100 / n}% - 4px)`,
                      }}
                      title={item.title}
                      type="button"
                    >
                      <span className="flex min-w-0 items-center gap-1">
                        {React.createElement(KIND_STYLE[item.kind].icon, {
                          'aria-hidden': true,
                          className: 'size-3.5 shrink-0',
                        })}
                        <span
                          className={cn('truncate font-semibold', item.done && 'line-through')}
                          dir="auto"
                        >
                          {item.title}
                        </span>
                      </span>
                      {height > 30 && (
                        <span className="truncate opacity-80 tabular-nums">
                          {formatTime(minutesOf(realStart), locale)}
                          {!isTask && ` – ${formatTime(minutesOf(realEnd), locale)}`}
                        </span>
                      )}
                      {item.onMove && !isTask && (
                        <span
                          aria-hidden
                          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                          onPointerDown={(e) => begin(e, item, 'resize')}
                        />
                      )}
                    </button>
                  )
                })}
                {isToday && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive"
                    style={{ top: (minutesOf(now) / 60) * hour - 1 }}
                  >
                    <span className="absolute -start-1.5 -top-[5px] size-3 rounded-full bg-destructive" />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Twelve small months; a press on a day opens it. Days with something on them are marked. */
export const YearGrid: React.FC<{
  items: CalItem[]
  now: Date
  jump?: number
  onDay: (day: Date) => void
  year: number
}> = ({ items, jump, now, onDay, year }) => {
  const { locale } = useI18n()
  const days = useMemo(() => byDay(items), [items])
  const todayKey = dayKey(startOfDay(now))
  const names =
    locale === 'fa'
      ? FA_MONTHS
      : Array.from({ length: 12 }, (_, i) =>
          new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(2000, i, 1)),
        )
  // Opening the current year brings this month to the top (under the pinned header).
  const current = useRef<HTMLElement>(null)
  const nowMonth = ymd(now, locale)
  useEffect(() => {
    const el = current.current
    if (!el || nowMonth.y !== year) return
    // Only the page scrolls (never an ancestor, which would push the pinned header away), and
    // after the parent's own "back to the top" on a view switch.
    const frame = requestAnimationFrame(() => {
      // Desktop: the year's own box scrolls; on smaller screens the page does.
      const box = el.parentElement!
      if (getComputedStyle(box).overflowY === 'auto') {
        box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 16
        return
      }
      const top = parseFloat(getComputedStyle(el).getPropertyValue('--cal-top')) || 64
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - top - 16 })
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, nowMonth.y, year])
  return (
    <div className="grid gap-x-6 gap-y-8 rounded-2xl border max-lg:-mx-4 max-lg:rounded-none max-lg:border-x-0 sm:max-lg:-mx-6 bg-card p-4 sm:grid-cols-2 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:grid-cols-3 2xl:grid-cols-4">
      {names.map((name, i) => {
        const m = i + 1
        return (
          <section
            className="flex scroll-mt-[calc(var(--cal-top,4rem)+1rem)] flex-col gap-2"
            key={name}
            ref={nowMonth.y === year && nowMonth.m === m ? current : undefined}
          >
            <h3 className="px-1 text-sm font-semibold">{name}</h3>
            <div className="grid grid-cols-7 text-center text-[0.6875rem] text-muted-foreground">
              {(locale === 'fa' ? FA_DAYS : EN_DAYS).map((d) => (
                <span className="py-1" key={d}>
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 justify-items-center gap-y-0.5">
              {monthGrid(year, m, locale).map((day) => {
                const key = dayKey(day)
                const inMonth = ymd(day, locale).m === m
                if (!inMonth) return <span className="size-8" key={key} />
                const busy = (days.get(key)?.length ?? 0) > 0
                return (
                  <button
                    className={cn(
                      'relative grid size-8 cursor-pointer place-items-center rounded-full text-xs transition-colors hover:bg-muted',
                      busy && 'font-semibold text-primary',
                      key === todayKey &&
                        'bg-primary font-medium text-primary-foreground hover:bg-primary',
                    )}
                    key={key}
                    onClick={() => onDay(day)}
                    type="button"
                  >
                    {localizeDigits(String(ymd(day, locale).d), locale)}
                    {busy && key !== todayKey && (
                      <span className="absolute bottom-0.5 size-1 rounded-full bg-primary" />
                    )}
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** The red "now" line of the schedule. */
const NowLine: React.FC<{ nowRef?: React.Ref<HTMLDivElement> }> = ({ nowRef }) => (
  <div aria-hidden className="relative h-0 py-px" ref={nowRef}>
    <span className="absolute inset-x-0 top-0 h-0.5 bg-destructive" />
    <span className="absolute -start-1.5 -top-[5px] size-3 rounded-full bg-destructive" />
  </div>
)

/**
 * Google Calendar's Schedule: one row per day from `from` on — the day's number, its month and
 * weekday, the other calendar's date — then each item as a dot, its time (or "All day") and title.
 * A red line marks now. `keep` lets older items stay (undone tasks).
 */
export const ScheduleList: React.FC<{
  empty: React.ReactNode
  from: Date
  items: CalItem[]
  jump?: number
  keep?: (item: CalItem) => boolean
  now: Date
}> = ({ empty, from, items, jump, keep, now: start }) => {
  const { locale, t } = useI18n()
  const now = useNow(start)
  const today = startOfDay(now)
  // Opening the list scrolls the red "now" line into view (after the page's own scroll reset).
  const nowLine = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const id = setTimeout(
      () => nowLine.current?.scrollIntoView({ behavior: 'instant', block: 'center' }),
      150,
    )
    return () => clearTimeout(id)
  }, [jump])
  const groups = useMemo(() => {
    const map = byDay(items)
    return [...map.entries()]
      .map(([key, list]) => {
        const day = startOfDay(new Date(list[0]!.start))
        const [y, m, d] = key.split('-').map(Number) as [number, number, number]
        const real = new Date(y, m - 1, d)
        return { day: real.getTime() ? real : day, items: list }
      })
      .map((g) => ({
        ...g,
        items: g.day >= from ? g.items : g.items.filter((i) => keep?.(i)),
      }))
      .filter((g) => g.items.length)
      .sort((a, b) => a.day.getTime() - b.day.getTime())
  }, [items, from, keep])

  if (!groups.length) return <>{empty}</>
  const digits = (n: number) => localizeDigits(String(n), locale)
  const label = (day: Date) =>
    locale === 'fa'
      ? `${FA_MONTHS[ymd(day, locale).m - 1]}، ${new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).format(day)}`
      : new Intl.DateTimeFormat('en-US', { month: 'short', weekday: 'short' })
          .format(day)
          .toUpperCase()
  const time = (item: CalItem) => {
    if (item.allDay) return t('calendar.allDay')
    const { end, start: s } = spanOf(item)
    if (item.kind === 'task' || !item.end) return formatTime(minutesOf(s), locale)
    return `${formatTime(minutesOf(s), locale)} – ${formatTime(minutesOf(end), locale)}`
  }
  // Where the red line goes: before the first group after today, or inside today's.
  const todayKey = dayKey(today)
  const hasToday = groups.some((g) => dayKey(g.day) === todayKey)
  const lineBefore = hasToday ? -1 : groups.findIndex((g) => g.day > today)

  return (
    <div className="tb-stagger shrink-0 overflow-hidden rounded-2xl border bg-card lg:min-h-0 lg:shrink lg:overflow-y-auto max-lg:-mx-4 max-lg:rounded-none max-lg:border-x-0 sm:max-lg:-mx-6">
      {groups.map(({ day, items: list }, gi) => {
        const isToday = dayKey(day) === todayKey
        const nextIndex = isToday ? list.findIndex((i) => !i.allDay && new Date(i.start) > now) : -2
        return (
          <React.Fragment key={dayKey(day)}>
            {gi === lineBefore && <NowLine nowRef={nowLine} />}
            <section className="flex gap-1 border-b border-border/60 px-3 py-2 last:border-b-0 max-sm:flex-col sm:gap-6 sm:px-5">
              <div className="flex shrink-0 items-start gap-2 pt-1 sm:w-40">
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-full text-xl font-medium tabular-nums',
                    isToday && 'bg-primary text-primary-foreground',
                  )}
                >
                  {digits(ymd(day, locale).d)}
                </span>
                <span className="flex min-w-0 flex-col pt-0.5 leading-tight">
                  <span
                    className={cn(
                      'truncate text-[0.6875rem] font-semibold',
                      isToday && 'text-primary',
                    )}
                  >
                    {label(day)}
                  </span>
                  <span className="truncate text-[0.625rem] text-muted-foreground">
                    {secondDate(day, locale)}
                  </span>
                </span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                {list.map((item, i) => (
                  <React.Fragment key={item.key}>
                    {i === nextIndex && <NowLine nowRef={nowLine} />}
                    <button
                      className={cn(
                        'flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg px-2 text-start text-sm transition-colors hover:bg-muted max-sm:flex-wrap max-sm:gap-x-2 max-sm:gap-y-1 max-sm:rounded-none max-sm:border-b max-sm:border-border/60 max-sm:py-2.5 max-sm:last:border-b-0 sm:gap-5',
                        item.planned && 'opacity-60',
                      )}
                      onClick={item.onOpen}
                      type="button"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'size-2.5 shrink-0 rounded-full',
                          !item.color && KIND_STYLE[item.kind].dot,
                        )}
                        style={item.color ? { backgroundColor: item.color } : undefined}
                      />
                      <span className="shrink-0 text-xs max-sm:flex-1 text-muted-foreground tabular-nums sm:w-32 sm:text-sm sm:text-foreground">
                        {time(item)}
                      </span>
                      <span
                        className={cn(
                          'flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[0.6875rem] font-medium',
                          KIND_STYLE[item.kind].chip,
                        )}
                      >
                        {React.createElement(KIND_STYLE[item.kind].icon, {
                          'aria-hidden': true,
                          className: 'size-3',
                        })}
                        {t(`mycal.kindOne.${item.kind}`)}
                      </span>
                      <span className="flex min-w-0 flex-col max-sm:basis-full sm:flex-1 sm:flex-row sm:items-center sm:gap-3">
                        <span
                          className={cn(
                            'sm:truncate',
                            item.done && 'text-muted-foreground line-through',
                          )}
                          dir="auto"
                        >
                          {item.title}
                        </span>
                        {item.sub && (
                          <span className="text-xs text-muted-foreground sm:truncate">
                            {item.sub}
                          </span>
                        )}
                      </span>
                    </button>
                  </React.Fragment>
                ))}
                {isToday && nextIndex === -1 && <NowLine nowRef={nowLine} />}
              </div>
            </section>
          </React.Fragment>
        )
      })}
      {lineBefore === -1 && !hasToday && <NowLine nowRef={nowLine} />}
    </div>
  )
}

/**
 * Day, week, year or schedule around `anchor`, with the same header as the month view: the side
 * column (`side`) beside it on wide screens.
 */
export const RangeView: React.FC<{
  anchor: Date
  controls?: React.ReactNode
  empty: React.ReactNode
  hideToday?: boolean
  items: CalItem[]
  /** Changes when "current" is pressed: the schedule scrolls to its now line. */
  jump?: number
  keep?: (item: CalItem) => boolean
  lead?: React.ReactNode
  now: Date
  onAnchor: (day: Date) => void
  /** A press on a year's day. */
  onOpenDay: (day: Date) => void
  onSlot?: (at: Date) => void
  range: Exclude<CalRange, 'month'>
  side?: React.ReactNode
  toolbar?: React.ReactNode
}> = ({
  anchor,
  controls,
  empty,
  hideToday,
  items,
  jump,
  keep,
  lead,
  now,
  onAnchor,
  onOpenDay,
  onSlot,
  range,
  side,
  toolbar,
}) => {
  const { dir, locale, t } = useI18n()
  const today = startOfDay(now)
  const at = ymd(anchor, locale)
  const step = (delta: number) =>
    onAnchor(
      range === 'day'
        ? shiftDays(anchor, delta)
        : range === 'week'
          ? shiftDays(anchor, delta * 7)
          : range === 'year'
            ? dateOf(at.y + delta, at.m, at.d, locale)
            : dateOf(at.y, at.m + delta, 1, locale),
    )
  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight
  const iconButton =
    'grid size-9 cursor-pointer place-items-center rounded-xl border bg-card hover:bg-muted'
  // Day and week: the whole page scrolls under a pinned toolbar and row of days.
  const hourly = range === 'day' || range === 'week'
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = bar.current
    if (!el) return
    const measure = () => root.current?.style.setProperty('--cal-top', `${el.offsetHeight}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const days =
    range === 'week'
      ? Array.from({ length: 7 }, (_, i) => shiftDays(weekStart(anchor, locale), i))
      : [startOfDay(anchor)]
  // Swipes turn the period on phones, as in the month.
  const touch = useRef<null | { x: number; y: number }>(null)
  const swipe = {
    onTouchEnd: (e: React.TouchEvent) => {
      const from = touch.current
      const p = e.changedTouches[0]
      touch.current = null
      if (!from || !p || range === 'schedule') return
      const dx = p.clientX - from.x
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(p.clientY - from.y) * 1.5) return
      step((dir === 'rtl' ? dx > 0 : dx < 0) ? 1 : -1)
    },
    onTouchStart: (e: React.TouchEvent) => {
      const p = e.touches[0]
      touch.current = p ? { x: p.clientX, y: p.clientY } : null
    },
  }

  return (
    <div
      className={cn('flex flex-1 flex-col lg:min-h-0', !hourly && 'gap-3', range === 'year' && 'min-h-0')}
      ref={root}
    >
      <div
        className={cn(
          'sticky top-0 z-30 flex flex-wrap items-center gap-2 bg-background pb-3 max-lg:-mx-4 max-lg:px-4 max-sm:gap-y-3 sm:max-lg:-mx-6 sm:max-lg:px-6 -mt-6 pt-6',
        )}
        ref={bar}
      >
        {lead}
        <div className="flex items-center gap-2 max-sm:order-first max-sm:w-full">
          <button
            aria-label={t('calendar.prevPeriod')}
            className={iconButton}
            data-shortcut="prev"
            onClick={() => step(-1)}
            type="button"
          >
            <Prev aria-hidden className="size-4" />
          </button>
          <h2 className="text-base max-sm:min-w-0 max-sm:flex-1 max-sm:text-lg sm:min-w-44">
            {range === 'year' ? (
              <span className="flex h-9 items-center justify-center px-2 font-medium tabular-nums">
                {localizeDigits(String(at.y), locale)}
              </span>
            ) : (
              <DateJump
                className="w-full"
                day={anchor}
                format={range === 'day' ? 'day' : 'full'}
                now={now}
                onPick={onAnchor}
              />
            )}
          </h2>
          <button
            aria-label={t('calendar.nextPeriod')}
            className={iconButton}
            data-shortcut="next"
            onClick={() => step(1)}
            type="button"
          >
            <Next aria-hidden className="size-4" />
          </button>
        </div>
        {!hideToday && (
          <Button
            className="h-9 rounded-xl max-sm:w-[calc((100%-3.8rem)/3)] max-sm:min-w-0 max-sm:flex-none"
            data-shortcut="today"
            onClick={() => onAnchor(today)}
            type="button"
            variant="outline"
          >
            {t('gantt.today')}
          </Button>
        )}
        {controls}
        <span className="grow max-sm:hidden" />
        {toolbar}
      </div>
      <div
        className={cn(
          'grid flex-1 gap-3 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]',
          range === 'year' && 'min-h-0',
          side && 'lg:grid-cols-[auto_minmax(0,1fr)]',
        )}
      >
        {side}
        <div
          className={cn('tb-page flex min-w-0 flex-col lg:min-h-0', range === 'year' && 'min-h-0')}
          key={range}
          {...swipe}
        >
          {range === 'year' ? (
            <YearGrid items={items} jump={jump} now={now} onDay={onOpenDay} year={at.y} />
          ) : range === 'schedule' ? (
            <ScheduleList
              empty={empty}
              from={startOfDay(anchor)}
              items={items}
              jump={jump}
              keep={keep}
              now={now}
            />
          ) : (
            <TimeGrid days={days} items={items} now={now} onSlot={onSlot} />
          )}
        </div>
      </div>
    </div>
  )
}
