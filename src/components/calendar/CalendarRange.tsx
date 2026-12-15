'use client'

import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleCheck } from 'lucide-react'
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
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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

const RANGES: CalRange[] = ['day', 'week', 'month', 'year', 'schedule']
/** One key per range, as in Google Calendar. */
const RANGE_KEY: Record<CalRange, { code: string; label: string }> = {
  day: { code: 'KeyD', label: 'D' },
  month: { code: 'KeyM', label: 'M' },
  schedule: { code: 'KeyA', label: 'A' },
  week: { code: 'KeyW', label: 'W' },
  year: { code: 'KeyY', label: 'Y' },
}

const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName))

/**
 * The range picker of Google Calendar: a menu of Day … Schedule with their keys, and a switch for
 * completed tasks. Hidden buttons keep `V` cycling through the ranges.
 */
export const RangeMenu: React.FC<{
  onChange: (range: CalRange) => void
  onShowDone: (on: boolean) => void
  showDone: boolean
  value: CalRange
}> = ({ onChange, onShowDone, showDone, value }) => {
  const { t } = useI18n()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || editable(e.target)) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      const range = RANGES.find((r) => RANGE_KEY[r].code === e.code)
      if (!range) return
      e.preventDefault()
      onChange(range)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onChange])
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full border bg-card ps-4 pe-3 text-sm font-medium transition-colors hover:bg-muted data-[state=open]:bg-muted max-sm:w-[calc((100%-3.8rem)/3)] max-sm:min-w-0 max-sm:flex-none max-sm:justify-between max-sm:ps-3 max-sm:pe-2"
            type="button"
          >
            {t(`calendar.range.${value}`)}
            <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {RANGES.map((range) => (
            <DropdownMenuItem
              className={cn('min-h-10', range === value && 'bg-primary/10 text-primary')}
              key={range}
              onSelect={() => onChange(range)}
            >
              {t(`calendar.range.${range}`)}
              <kbd className="ms-auto font-sans text-xs text-muted-foreground">
                {RANGE_KEY[range].label}
              </kbd>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={showDone}
            className="min-h-10"
            onCheckedChange={(on) => onShowDone(Boolean(on))}
            onSelect={(e) => e.preventDefault()}
          >
            {t('calendar.showDone')}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {RANGES.map((range) => (
        <button
          aria-hidden
          aria-pressed={range === value}
          className="sr-only"
          data-shortcut="view"
          key={range}
          onClick={() => onChange(range)}
          tabIndex={-1}
          type="button"
        />
      ))}
    </>
  )
}

/** Calendar or tasks: Google Calendar's two-icon switch. */
export const ModeToggle: React.FC<{ onChange: (mode: CalMode) => void; value: CalMode }> = ({
  onChange,
  value,
}) => {
  const { t } = useI18n()
  return (
    <div
      className="flex h-9 overflow-hidden rounded-full border bg-card max-sm:w-[calc((100%-3.8rem)/3)] max-sm:min-w-0 max-sm:flex-none"
      role="group"
    >
      {(['calendar', 'tasks'] as const).map((mode, i) => {
        const Icon = mode === 'calendar' ? CalendarDays : CircleCheck
        return (
          <button
            aria-label={t(`calendar.mode.${mode}`)}
            aria-pressed={value === mode}
            className={cn(
              'grid w-12 cursor-pointer place-items-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-sm:w-auto max-sm:flex-1',
              i > 0 && 'border-s',
              value === mode && 'bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary',
            )}
            key={mode}
            onClick={() => onChange(mode)}
            title={t(`calendar.mode.${mode}`)}
            type="button"
          >
            <Icon aria-hidden className="size-[1.125rem]" />
          </button>
        )
      })}
    </div>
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
  const allDay = useMemo(() => byDay(items.filter((i) => i.allDay)), [items])
  const timed = useMemo(() => items.filter((i) => !i.allDay), [items])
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
    <div className="flex flex-1 flex-col max-lg:-mx-4 sm:max-lg:-mx-6">
      <div className="sticky top-[var(--cal-top,0px)] z-20 border-b bg-background" ref={head}>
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
                  const height = ((end - from) / 60) * hour - 2
                  const { end: realEnd, start: realStart } = spanOf(item)
                  return (
                    <button
                      className={cn(
                        'absolute flex cursor-pointer flex-col overflow-hidden rounded-md border-s-[3px] px-1.5 py-0.5 text-start text-xs leading-tight shadow-xs transition-[filter] hover:brightness-110',
                        look.className,
                        item.planned && 'opacity-60',
                        item.done && 'opacity-60',
                      )}
                      key={item.key}
                      onClick={item.onOpen}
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
                      <span
                        className={cn('truncate font-semibold', item.done && 'line-through')}
                        dir="auto"
                      >
                        {item.title}
                      </span>
                      {height > 30 && (
                        <span className="truncate opacity-80 tabular-nums">
                          {formatTime(minutesOf(realStart), locale)} –{' '}
                          {formatTime(minutesOf(realEnd), locale)}
                        </span>
                      )}
                    </button>
                  )
                })}
                {isToday && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-red-500"
                    style={{ top: (minutesOf(now) / 60) * hour - 1 }}
                  >
                    <span className="absolute -start-1.5 -top-[5px] size-3 rounded-full bg-red-500" />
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
  onDay: (day: Date) => void
  year: number
}> = ({ items, now, onDay, year }) => {
  const { locale } = useI18n()
  const days = useMemo(() => byDay(items), [items])
  const todayKey = dayKey(startOfDay(now))
  const names =
    locale === 'fa'
      ? FA_MONTHS
      : Array.from({ length: 12 }, (_, i) =>
          new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(2000, i, 1)),
        )
  return (
    <div className="grid gap-x-6 gap-y-8 rounded-2xl border bg-card p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3 2xl:grid-cols-4">
      {names.map((name, i) => {
        const m = i + 1
        return (
          <section className="flex flex-col gap-2" key={name}>
            <h3 className="px-1 text-sm font-bold">{name}</h3>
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
                      busy && 'font-bold text-primary',
                      key === todayKey &&
                        'bg-primary font-bold text-primary-foreground hover:bg-primary',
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
const NowLine: React.FC = () => (
  <div aria-hidden className="relative h-0 py-px">
    <span className="absolute inset-x-0 top-0 h-0.5 bg-red-500" />
    <span className="absolute -start-1.5 -top-[5px] size-3 rounded-full bg-red-500" />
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
  keep?: (item: CalItem) => boolean
  now: Date
}> = ({ empty, from, items, keep, now: start }) => {
  const { locale, t } = useI18n()
  const now = useNow(start)
  const today = startOfDay(now)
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
    <div className="tb-stagger overflow-hidden rounded-2xl border bg-card">
      {groups.map(({ day, items: list }, gi) => {
        const isToday = dayKey(day) === todayKey
        const nextIndex = isToday ? list.findIndex((i) => !i.allDay && new Date(i.start) > now) : -2
        return (
          <React.Fragment key={dayKey(day)}>
            {gi === lineBefore && <NowLine />}
            <section className="flex gap-3 border-b border-border/60 px-3 py-2 last:border-b-0 sm:gap-6 sm:px-5">
              <div className="flex w-28 shrink-0 items-start gap-2 pt-1 sm:w-40">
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
                    {i === nextIndex && <NowLine />}
                    <button
                      className={cn(
                        'flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg px-2 text-start text-sm transition-colors hover:bg-muted sm:gap-5',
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
                      <span className="w-24 shrink-0 text-xs text-muted-foreground tabular-nums sm:w-32 sm:text-sm sm:text-foreground">
                        {time(item)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                        <span
                          className={cn(
                            'truncate',
                            item.done && 'text-muted-foreground line-through',
                          )}
                          dir="auto"
                        >
                          {item.title}
                        </span>
                        {item.sub && (
                          <span className="truncate text-xs text-muted-foreground">{item.sub}</span>
                        )}
                      </span>
                    </button>
                  </React.Fragment>
                ))}
                {isToday && nextIndex === -1 && <NowLine />}
              </div>
            </section>
          </React.Fragment>
        )
      })}
      {lineBefore === -1 && !hasToday && <NowLine />}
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
  items: CalItem[]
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
  items,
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
    if (!el || !hourly) return
    const measure = () => root.current?.style.setProperty('--cal-top', `${el.offsetHeight}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [hourly])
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
    <div className={cn('flex flex-1 flex-col', !hourly && 'min-h-0 gap-3 max-sm:gap-6')} ref={root}>
      <div
        className={cn(
          'flex flex-wrap items-center gap-2 max-sm:gap-y-6',
          hourly &&
            'sticky top-0 z-30 bg-background pb-3 max-lg:-mx-4 max-lg:px-4 max-sm:gap-y-3 sm:max-lg:-mx-6 sm:max-lg:px-6 lg:-mt-3 lg:pt-3',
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
              <span className="flex h-9 items-center justify-center px-2 font-bold tabular-nums">
                {localizeDigits(String(at.y), locale)}
              </span>
            ) : (
              <DateJump className="w-full" day={anchor} now={now} onPick={onAnchor} />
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
        <Button
          className="h-9 rounded-xl max-sm:w-[calc((100%-3.8rem)/3)] max-sm:min-w-0 max-sm:flex-none"
          data-shortcut="today"
          onClick={() => onAnchor(today)}
          type="button"
          variant="outline"
        >
          {t('gantt.today')}
        </Button>
        {controls}
        <span className="grow max-sm:hidden" />
        {toolbar}
      </div>
      <div
        className={cn(
          'grid flex-1 gap-3',
          !hourly && 'min-h-0',
          side && 'lg:grid-cols-[auto_minmax(0,1fr)]',
        )}
      >
        {side}
        <div
          className={cn('tb-page flex min-w-0 flex-col', !hourly && 'min-h-0')}
          key={range}
          {...swipe}
        >
          {range === 'year' ? (
            <YearGrid items={items} now={now} onDay={onOpenDay} year={at.y} />
          ) : range === 'schedule' ? (
            <ScheduleList
              empty={empty}
              from={startOfDay(anchor)}
              items={items}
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
