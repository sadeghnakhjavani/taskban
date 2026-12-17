'use client'

import {
  BellRing,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  Plus,
  SquareCheckBig,
  Users,
} from 'lucide-react'
import Link from 'next/link'
import React, { useMemo, useState } from 'react'

import {
  EN_DAYS,
  FA_DAYS,
  FA_MONTHS,
  formatLongDay,
  formatTime,
  startOfDay,
  ymd,
  weekStart,
} from '@/components/board/DuePicker'
import { GoogleIcon } from '@/components/shell/GoogleIcon'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { dayKey, eventDays, monthGrid, shiftDays } from '@/lib/calendar'
import { localizeDigits } from '@/lib/i18n/digits'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { DateJump, dateOf, titleOf } from './DateJump'

export type CalKind = 'google' | 'meeting' | 'reminder' | 'task'

/** One thing on a calendar: a task's due day, a meeting, a reminder or a Google event. */
export type CalItem = {
  allDay?: boolean
  /** Its calendar's colour (hex); without it, the kind's colour. */
  color?: null | string
  done?: boolean
  end?: null | string
  href?: string
  /** Instead of the kind's icon (e.g. a birthday). */
  icon?: React.ElementType
  key: string
  kind: CalKind
  onOpen?: () => void
  /** Set when the hour grids may drag it to another time or day (and, but a task, resize it). */
  onMove?: (to: { end: null | string; start: string }) => void
  /** An occurrence of a repeating task or meeting not created yet: drawn faintly. */
  planned?: boolean
  start: string
  /** Second line: its project or workspace. */
  sub?: null | string
  title: string
}

export const KIND_STYLE: Record<CalKind, { chip: string; dot: string; icon: React.ElementType }> = {
  google: {
    chip: 'border border-dashed border-foreground/25 text-foreground',
    dot: 'bg-foreground/35',
    icon: GoogleIcon,
  },
  meeting: {
    chip: 'bg-foreground/12 text-foreground',
    dot: 'bg-foreground/70',
    icon: Users,
  },
  reminder: {
    chip: 'border border-foreground/20 text-foreground',
    dot: 'bg-foreground/50',
    icon: BellRing,
  },
  task: { chip: 'bg-muted text-foreground', dot: 'bg-foreground', icon: SquareCheckBig },
}

/** Items by day key; a multi-day item shows on each of its days. */
export const byDay = (items: CalItem[]) => {
  const map = new Map<string, CalItem[]>()
  for (const item of [...items].sort((a, b) => a.start.localeCompare(b.start)))
    for (const day of eventDays(item.start, item.allDay ? item.end : null)) {
      const key = dayKey(day)
      map.set(key, [...(map.get(key) ?? []), item])
    }
  return map
}

/** One line of a day: icon, time, title (and its project in full rows). */
export const CalChip: React.FC<{ flat?: boolean; full?: boolean; item: CalItem }> = ({
  flat,
  full,
  item,
}) => {
  const { dir, locale } = useI18n()
  const style = KIND_STYLE[item.kind]
  const Icon = item.icon ?? style.icon
  const d = new Date(item.start)
  // Flat (Google-like): a timed event is a plain line with a dot; the rest are bars.
  const line = Boolean(flat && !full && !item.allDay && item.kind !== 'task')
  const dotColor = item.color || undefined
  const body = (
    <>
      {line ? (
        <span
          aria-hidden
          className={cn('size-2 shrink-0 rounded-full', !dotColor && KIND_STYLE[item.kind].dot)}
          style={dotColor ? { backgroundColor: dotColor } : undefined}
        />
      ) : (
        <Icon aria-hidden className={cn('shrink-0', full ? 'size-4' : 'size-3.5')} />
      )}
      {!item.allDay && item.kind !== 'task' && (
        <span className="shrink-0 tabular-nums">
          {formatTime(d.getHours() * 60 + d.getMinutes(), locale)}
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className={cn('truncate', item.done && 'line-through opacity-70')} dir={dir}>
          {item.title}
        </span>
        {full && item.sub && (
          <span className="truncate text-xs font-normal opacity-75">{item.sub}</span>
        )}
      </span>
    </>
  )
  const className = cn(
    'flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 text-start text-xs font-medium transition-colors hover:brightness-95',
    full ? 'min-h-11 px-3 py-1.5 text-sm' : 'h-6',
    !line && !item.color && style.chip,
    line && 'font-normal text-foreground hover:bg-muted',
    item.planned && 'opacity-60 outline-1 outline-current/40 outline-dashed -outline-offset-1',
  )
  // A calendar's colour: a light wash of it, and text mixed towards the page's text colour.
  const tint: React.CSSProperties | undefined =
    item.color && !line
      ? {
          backgroundColor: `color-mix(in oklch, ${item.color} 16%, transparent)`,
          color: `color-mix(in oklch, ${item.color} 70%, var(--foreground))`,
        }
      : undefined
  if (item.href)
    return (
      <Link
        className={className}
        data-tip-sub={item.sub ?? undefined}
        href={item.href}
        style={tint}
        title={item.title}
      >
        {body}
      </Link>
    )
  return (
    <button
      className={cn(className, item.onOpen ? 'cursor-pointer' : 'cursor-default')}
      data-tip-sub={item.sub ?? undefined}
      onClick={item.onOpen}
      style={tint}
      title={item.title}
      type="button"
    >
      {body}
    </button>
  )
}

export type CalView = 'month' | 'upcoming'
const VIEW_ICON: Record<CalView, React.ElementType> = { month: CalendarDays, upcoming: ListTodo }

/** Month or upcoming: icon and label on wide screens, the icon alone on phones. */
export const ViewSwitch: React.FC<{ onChange: (view: CalView) => void; value: CalView }> = ({
  onChange,
  value,
}) => {
  const { t } = useI18n()
  return (
    <div className="flex h-9 items-center gap-0.5 rounded-full border bg-card p-0.5" role="group">
      {(['month', 'upcoming'] as const).map((view) => {
        const Icon = VIEW_ICON[view]
        return (
          <button
            aria-label={t(`calendar.view.${view}`)}
            aria-pressed={value === view}
            className={cn(
              'flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:px-2.5',
              value === view && 'bg-primary/10 text-primary hover:text-primary',
            )}
            data-shortcut="view"
            key={view}
            onClick={() => onChange(view)}
            title={t(`calendar.view.${view}`)}
            type="button"
          >
            <Icon aria-hidden className="size-4" />
            <span className="max-sm:hidden">{t(`calendar.view.${view}`)}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The month a MonthView shows, for a side column that drives it (a mini month). */
export type MonthCtx = {
  month: { d: number; m: number; y: number }
  selected: Date
  setMonth: (m: { d: number; m: number; y: number }) => void
  setSelected: (day: Date) => void
  today: Date
}

/** Rows a day cell shows before "+n". */
const CELL_ROWS = 3

/** Coloured bullets on a week card before "+n". */
const DOTS = 5

const PlainCell: React.FC<{ children: React.ReactNode; className: string; day: Date }> = ({
  children,
  className,
}) => <div className={className}>{children}</div>

/**
 * A month of days with what happens on each. A day press calls `onDay` (desktop), and on phones
 * picks the day, listed under the grid. `toolbar` sits beside the month switcher.
 */
export const MonthView: React.FC<{
  items: CalItem[]
  now: Date
  onDay?: (day: Date) => void
  /** Right after "today" (e.g. a view switch). */
  controls?: React.ReactNode
  hideToday?: boolean
  /** Before the month switcher (e.g. a sidebar toggle). */
  lead?: React.ReactNode
  /** Google-like look: plain event lines, a secondary date, no tinted weekends. */
  flat?: boolean
  /** Only the picked day's week (one row), turned a week at a time. */
  week?: boolean
  /** A column beside the grid, its top level with the grid's; a function gets the month state. */
  side?: React.ReactNode | ((ctx: MonthCtx) => React.ReactNode)
  /** `side` hides itself on wide screens: the grid takes its column. */
  sideHidden?: boolean
  /** At the far end of the header row (e.g. filters). */
  toolbar?: React.ReactNode
  /** The month shown, when its owner keeps it (shared with other views). */
  month?: { d: number; m: number; y: number }
  onMonth?: (month: { d: number; m: number; y: number }) => void
  /** Sits under other page content (a project's tabs): the pinned header keeps below it. */
  inset?: boolean
  /** A row under the header (e.g. the phone's folded filters). */
  below?: React.ReactNode
  /** Holidays by day key: a red day number, the name beside it and in the phone's list. */
  holidays?: Map<string, string[]>
  /** Replaces a grid day's box (e.g. a drop target). */
  Cell?: React.ComponentType<{ children: React.ReactNode; className: string; day: Date }>
  /** Wraps a line in a grid day (e.g. to drag it). */
  wrapItem?: (item: CalItem, chip: React.ReactNode) => React.ReactNode
}> = ({
  below,
  Cell,
  controls,
  flat,
  hideToday,
  holidays,
  inset,
  items,
  lead,
  month: heldMonth,
  now,
  onDay,
  onMonth,
  side,
  sideHidden,
  toolbar,
  week,
  wrapItem,
}) => {
  const { dir, locale, t } = useI18n()
  const today = startOfDay(now)
  const [ownMonth, setOwnMonth] = useState(() => ymd(now, locale))
  const month = heldMonth ?? ownMonth
  type Ymd = typeof month
  const setMonth = (next: ((v: Ymd) => Ymd) | Ymd) => {
    const value = typeof next === 'function' ? next(month) : next
    ;(onMonth ?? setOwnMonth)(value)
  }
  // The picked day is the month's own `d`, so the title and the grid never disagree.
  const selected = dateOf(month.y, month.m, month.d, locale)
  const setSelected = (day: Date) => setMonth(ymd(day, locale))
  const days = useMemo(() => byDay(items), [items])
  const digits = (n: number) => localizeDigits(String(n), locale)
  const weekend = (day: Date) =>
    locale === 'fa' ? day.getDay() === 5 : day.getDay() === 0 || day.getDay() === 6
  const step = (delta: number) =>
    week
      ? setSelected(shiftDays(selected, delta * 7))
      : setMonth((v) => {
          const m = v.m + delta
          return m < 1
            ? { ...v, m: 12, y: v.y - 1 }
            : m > 12
              ? { ...v, m: 1, y: v.y + 1 }
              : { ...v, m }
        })
  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight
  const iconButton =
    'grid size-9 cursor-pointer place-items-center rounded-xl border bg-card hover:bg-muted'
  const selectedItems = days.get(dayKey(selected)) ?? []
  const sideNode =
    typeof side === 'function' ? side({ month, selected, setMonth, setSelected, today }) : side
  const other = locale === 'fa' ? 'en' : 'fa'
  // The pinned header's height, for the side panel to sit under it.
  const root = React.useRef<HTMLDivElement>(null)
  const bar = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const el = bar.current
    if (!el || !flat) return
    const measure = () => root.current?.style.setProperty('--cal-top', `${el.offsetHeight}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [flat])
  // Phones, under a page's tabs: once the grid scrolls, the pinned header folds into one row,
  // the month and year before the view and filter buttons.
  const folds = Boolean(flat && inset && !week)
  const [compact, setCompact] = React.useState(false)
  const title = React.useRef<HTMLHeadingElement>(null)
  const fullHeight = React.useRef(0)
  /** Where each part of the header was, to slide it from there. */
  const from = React.useRef(new Map<Element, DOMRect>())
  const parts = () =>
    [title.current, ...Array.from(bar.current?.children ?? [])].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && !el.contains(title.current?.parentElement ?? null),
    )
  React.useEffect(() => {
    if (!folds) return setCompact(false)
    const onScroll = () => {
      const el = bar.current
      if (!el || !root.current) return
      const stick = parseFloat(getComputedStyle(el).top) || 0
      const passed = stick - root.current.getBoundingClientRect().top
      const phone = window.matchMedia('(max-width: 639px)').matches
      setCompact((was) => {
        const next = phone && passed > (was ? 8 : 56)
        if (next !== was) {
          if (!was) fullHeight.current = el.offsetHeight
          from.current = new Map(
            [title.current, ...parts()].map((part) => [part!, part!.getBoundingClientRect()]),
          )
        }
        return next
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [folds]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useLayoutEffect(() => {
    const el = bar.current
    if (!el) return
    // The height the header gave up stays as space below it, so the page does not jump.
    el.style.marginBottom = compact ? `${Math.max(0, fullHeight.current - el.offsetHeight)}px` : ''
    const moved = from.current
    from.current = new Map()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    moved.forEach((was, part) => {
      const now = part.getBoundingClientRect()
      if (!now.width || !was.width) return
      const dx = was.left + was.width / 2 - (now.left + now.width / 2)
      const dy = was.top + was.height / 2 - (now.top + now.height / 2)
      const scale = part === title.current ? (compact ? 1.25 : 0.8) : 1
      part.animate(
        [{ transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transform: 'none' }],
        { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      )
    })
  }, [compact])
  // Phones: a sideways swipe on the grid turns the month (mirrored in RTL).
  const touch = React.useRef<null | { x: number; y: number }>(null)
  const onTouchStart = (e: React.TouchEvent) => {
    const p = e.touches[0]
    touch.current = p ? { x: p.clientX, y: p.clientY } : null
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const from = touch.current
    const p = e.changedTouches[0]
    touch.current = null
    if (!from || !p || week) return
    const dx = p.clientX - from.x
    const dy = p.clientY - from.y
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    step((dir === 'rtl' ? dx > 0 : dx < 0) ? 1 : -1)
  }

  return (
    <div
      className={cn('flex flex-col gap-3', flat ? 'flex-1 lg:min-h-0' : 'max-sm:gap-6')}
      ref={root}
    >
      <div
        className={cn(
          'flex flex-wrap items-center gap-2',
          flat
            ? 'sticky top-[var(--tabs-h,0px)] z-20 bg-background pb-3 max-lg:-mx-4 max-lg:px-4 max-sm:gap-y-3 sm:max-lg:-mx-6 sm:max-lg:px-6'
            : 'max-sm:gap-y-6',
          flat && (inset ? 'pt-1' : '-mt-6 pt-6'),
          compact && 'max-sm:py-2',
        )}
        ref={bar}
      >
        {lead}
        <div
          className={cn(
            'flex items-center gap-2 max-sm:order-first',
            !compact && 'max-sm:w-full',
          )}
        >
          {!week && !compact && (
            <button
              aria-label={t('calendar.prev')}
              className={iconButton}
              data-shortcut="prev"
              onClick={() => step(-1)}
              type="button"
            >
              <Prev aria-hidden className="size-4" />
            </button>
          )}
          <h2
            className={cn(
              'text-base sm:min-w-44',
              !compact && 'max-sm:min-w-0 max-sm:flex-1 max-sm:text-lg',
            )}
            ref={title}
          >
            {week ? (
              <span className="flex h-9 items-center justify-center px-2 font-medium whitespace-nowrap">
                {titleOf(today, locale, 'week')}
              </span>
            ) : (
              <DateJump
                className="w-full"
                day={selected}
                format={week ? 'week' : 'month'}
                now={now}
                onPick={setSelected}
              />
            )}
          </h2>
          {!week && !compact && (
            <button
              aria-label={t('calendar.next')}
              className={iconButton}
              data-shortcut="next"
              onClick={() => step(1)}
              type="button"
            >
              <Next aria-hidden className="size-4" />
            </button>
          )}
        </div>
        {!hideToday && (
          <Button
            data-shortcut="today"
            className="h-9 rounded-xl max-sm:w-[calc((100%-3.8rem)/3)] max-sm:min-w-0 max-sm:flex-none"
            onClick={() => setSelected(today)}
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
      {below}
      <div
        className={cn(
          // One column that may not grow past the page: a long truncated title (the list beside
          // the grid) would otherwise widen it on phones.
          'grid grid-cols-[minmax(0,1fr)] gap-3',
          flat ? 'md:flex-1 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]' : 'items-start',
          sideNode &&
            !sideHidden &&
            (flat ? 'lg:grid-cols-[auto_minmax(0,1fr)]' : 'lg:grid-cols-[minmax(0,1fr)_auto]'),
        )}
      >
        {flat && sideNode}
        <div className={cn('flex min-w-0 flex-col gap-3', flat && 'lg:min-h-0')}>
          <div
            className={cn(
              'overflow-hidden rounded-2xl border bg-card max-md:overflow-clip',
              flat && 'max-lg:-mx-4 max-lg:rounded-none max-lg:border-x-0 sm:max-lg:-mx-6',
              flat && 'max-md:border-0',
              flat && week && 'max-md:bg-transparent max-md:px-4',
              flat &&
                'md:flex md:min-h-[28rem] md:flex-1 md:flex-col lg:min-h-0 lg:overflow-y-auto',
            )}
          >
            {/* Phones: the month's name over its days, as in the year view. */}
            {flat && !week && (
              <h3 className="px-4 pt-4 pb-1 text-sm font-semibold md:hidden">
                {locale === 'fa'
                  ? FA_MONTHS[month.m - 1]
                  : new Intl.DateTimeFormat('en-US', { month: 'long' }).format(
                      new Date(2000, month.m - 1, 1),
                    )}
              </h3>
            )}
            {/* Phones, week: seven larger cards (three, three, then one across), each with its items. */}
            {flat && week && (
              <div className="grid grid-cols-3 gap-2.5 md:hidden">
                {Array.from({ length: 7 }, (_, i) => shiftDays(weekStart(today, locale), i)).map(
                  (day, i) => {
                    const key = dayKey(day)
                    const entries = days.get(key) ?? []
                    const isToday = key === dayKey(today)
                    const isSelected = key === dayKey(selected)
                    return (
                      <section
                        className={cn(
                          'flex min-h-24 min-w-0 flex-col gap-2 rounded-2xl border bg-card p-2.5',

                          isSelected && 'border-primary/50',
                        )}
                        key={key}
                        onClick={() => setSelected(day)}
                      >
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={cn(
                              'grid size-8 shrink-0 place-items-center rounded-full text-sm font-medium',
                              isToday && 'bg-primary text-primary-foreground',
                              !isToday && isSelected && 'bg-primary/15 text-primary',
                            )}
                          >
                            {digits(ymd(day, locale).d)}
                          </span>
                          <span className="max-w-full truncate px-0.5 text-xs font-semibold text-muted-foreground">
                            {new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
                              weekday: 'long',
                            }).format(day)}
                          </span>
                        </div>
                        {entries.length > 0 && (
                          <div className="flex min-w-0 flex-wrap items-center gap-1">
                            {entries.slice(0, DOTS).map((item) => (
                              <span
                                aria-hidden
                                className={cn(
                                  'size-2.5 rounded-full',
                                  !item.color && KIND_STYLE[item.kind].dot,
                                )}
                                key={item.key}
                                style={item.color ? { backgroundColor: item.color } : undefined}
                              />
                            ))}
                            {entries.length > DOTS && (
                              <span className="text-xs leading-none font-medium text-muted-foreground">
                                +{digits(entries.length - DOTS)}
                              </span>
                            )}
                          </div>
                        )}
                      </section>
                    )
                  },
                )}
              </div>
            )}
            <div
              className={cn(
                week && 'max-md:hidden',
                'grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground',
                flat && 'max-md:border-b-0',
                // Phones: the days' names stay under the toolbar while the month scrolls.
                flat && 'max-md:sticky max-md:top-[calc(var(--tabs-h,0px)+var(--cal-top,0px))] max-md:z-10 max-md:bg-card',
                // Desktop: the days' names stay while the box scrolls.
                flat && 'lg:sticky lg:top-0 lg:z-10 lg:shrink-0 lg:bg-card',
              )}
            >
              {(locale === 'fa' ? FA_DAYS : EN_DAYS).map((name) => (
                <span className="py-2" key={name}>
                  {name}
                </span>
              ))}
            </div>
            {/* Keyed by month, so a new month arrives again. */}
            <div
              className={cn(
                'tb-cells -me-px -mb-px grid grid-cols-7',
                week && 'max-md:hidden',
                flat && 'md:flex-1 md:auto-rows-fr',
              )}
              key={week ? dayKey(weekStart(today, locale)) : `${month.y}-${month.m}`}
              onTouchEnd={onTouchEnd}
              onTouchStart={onTouchStart}
            >
              {(week
                ? Array.from({ length: 7 }, (_, i) => shiftDays(weekStart(today, locale), i))
                : monthGrid(month.y, month.m, locale)
              ).map((day) => {
                const key = dayKey(day)
                const entries = days.get(key) ?? []
                const { d, m } = ymd(day, locale)
                const isToday = key === dayKey(today)
                const isSelected = key === dayKey(selected)
                const outside = !week && m !== month.m
                const holiday = holidays?.get(key)
                const off = weekend(day) || !!holiday
                const Box = Cell ?? PlainCell
                return (
                  <Box
                    day={day}
                    className={cn(
                      'relative flex min-h-14 min-w-0 flex-col gap-1 border-e border-b p-1 transition-colors md:min-h-28',
                      week && 'min-h-24 md:min-h-64',
                      flat && 'border-border/60',
                      !flat && off && 'bg-destructive/5',
                      outside && 'bg-muted/40 text-muted-foreground',
                      // Phones: days of the neighbouring months stay blank, as in the year view.
                      outside && flat && 'max-md:bg-transparent max-md:*:invisible',
                      flat && 'max-md:min-h-12 max-md:gap-0.5 max-md:border-transparent',
                      onDay && 'md:hover:bg-primary/5',
                    )}
                    key={key}
                  >
                    <button
                      aria-label={formatLongDay(day, locale)}
                      className="absolute inset-0 cursor-pointer"
                      onClick={() => {
                        setSelected(day)
                        if (onDay && window.matchMedia('(min-width: 768px)').matches) onDay(day)
                      }}
                      type="button"
                    />
                    <span
                      className={cn(
                        'pointer-events-none flex items-center gap-1',
                        flat && 'justify-center',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-7 place-items-center rounded-full text-xs font-medium transition-colors max-md:size-8 max-md:text-sm',
                          (!flat || !isToday) && off && 'text-destructive-foreground',
                          // Phones, as in the year view: days with something are bold and blue.
                          flat && !isToday && 'max-md:text-foreground',
                          flat &&
                            !isToday &&
                            entries.length > 0 &&
                            'max-md:font-medium max-md:text-primary',
                          outside && 'opacity-45',
                          // Today is filled, the picked day is a soft circle.
                          isSelected && !isToday && 'bg-primary/15 text-primary',
                          isToday && 'bg-primary text-primary-foreground',
                        )}
                      >
                        {digits(d)}
                      </span>
                      {flat && (
                        <span className="text-xs font-normal text-muted-foreground max-md:hidden">
                          ({digits(ymd(day, other).d)})
                        </span>
                      )}
                      {holiday && (
                        <span
                          className="min-w-0 truncate text-[0.65rem] text-destructive-foreground max-md:hidden"
                          title={holiday.join('، ')}
                        >
                          {holiday[0]}
                        </span>
                      )}
                    </span>
                    <div className="relative hidden flex-col gap-1 md:flex">
                      {entries.slice(0, CELL_ROWS).map((item) => {
                        const chip = <CalChip flat={flat} item={item} />
                        return (
                          <React.Fragment key={item.key}>
                            {wrapItem ? wrapItem(item, chip) : chip}
                          </React.Fragment>
                        )
                      })}
                      {entries.length > CELL_ROWS && (
                        <Popover>
                          <PopoverTrigger asChild>
                            <button
                              className="h-6 cursor-pointer rounded-md text-xs font-semibold text-muted-foreground hover:bg-muted"
                              type="button"
                            >
                              {t('calendar.more', { n: digits(entries.length - CELL_ROWS) })}
                            </button>
                          </PopoverTrigger>
                          <PopoverContent align="start" className="w-80 p-2">
                            <h3 className="px-1.5 pb-2 text-sm font-semibold">
                              {formatLongDay(day, locale)}
                            </h3>
                            <div className="flex flex-col gap-1.5">
                              {entries.map((item) => (
                                <CalChip full item={item} key={item.key} />
                              ))}
                              {onDay && (
                                <Button
                                  className="mt-1 h-10 rounded-xl"
                                  onClick={() => onDay(day)}
                                  type="button"
                                  variant="outline"
                                >
                                  {t('common.add')}
                                </Button>
                              )}
                            </div>
                          </PopoverContent>
                        </Popover>
                      )}
                    </div>
                    {entries.length > 0 && (
                      <span
                        aria-hidden
                        className="pointer-events-none flex h-1.5 items-center justify-center md:hidden"
                      >
                        {!isToday && (
                          <span
                            className={cn(
                              'size-1 rounded-full bg-primary',
                              outside && 'opacity-50',
                            )}
                          />
                        )}
                      </span>
                    )}
                  </Box>
                )
              })}
            </div>
          </div>
          {/* Phones list the picked day right under the grid. */}
          <section className={cn('flex flex-col gap-2 md:hidden', !inset && 'pb-24')}>
            <div
              className={cn(
                'flex min-h-10 items-center gap-2 px-1',
                flat && 'max-md:sticky max-md:top-[calc(var(--tabs-h,0px)+var(--cal-top,0px))] max-md:z-10 max-md:bg-background',
              )}
            >
              <h3 className="text-base font-semibold">{formatLongDay(selected, locale)}</h3>
              {dayKey(selected) === dayKey(today) && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  {t('gantt.today')}
                </span>
              )}
              {selectedItems.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  {t('calendar.day.count', { n: digits(selectedItems.length) })}
                </span>
              )}
              <span className="grow" />
              {onDay && (
                <button
                  aria-label={t('common.add')}
                  className="flex h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-sm font-semibold text-primary hover:bg-primary/10"
                  onClick={() => onDay(selected)}
                  type="button"
                >
                  <Plus aria-hidden className="size-4" />
                  {t('common.add')}
                </button>
              )}
            </div>
            <div className="tb-stagger flex flex-col gap-2" key={dayKey(selected)}>
              {holidays?.get(dayKey(selected))?.map((title) => (
                <p className="px-1 text-sm font-semibold text-destructive-foreground" key={title}>
                  {title}
                </p>
              ))}
              {selectedItems.map((item) => (
                <CalChip full item={item} key={item.key} />
              ))}
              {!selectedItems.length && (
                <p className="rounded-2xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                  {t('calendar.day.empty')}
                </p>
              )}
            </div>
          </section>
        </div>
        {!flat && sideNode}
      </div>
    </div>
  )
}

/**
 * Items grouped by day, each day a card: from today on (`upcoming`), or most recent first
 * (`past`). `render` draws a row; the default is a full chip.
 */
export const AgendaList: React.FC<{
  direction: 'past' | 'upcoming'
  empty: React.ReactNode
  items: CalItem[]
  now: Date
  render?: (item: CalItem) => React.ReactNode
}> = ({ direction, empty, items, now, render }) => {
  const { dir, locale, t } = useI18n()
  const today = startOfDay(now)
  const groups = useMemo(() => {
    const sorted = [...items].sort((a, b) =>
      direction === 'past' ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start),
    )
    const out: { day: Date; items: CalItem[] }[] = []
    for (const item of sorted) {
      const day = startOfDay(new Date(item.start))
      const last = out[out.length - 1]
      if (last && dayKey(last.day) === dayKey(day)) last.items.push(item)
      else out.push({ day, items: [item] })
    }
    return out
  }, [items, direction])

  if (!groups.length) return <>{empty}</>
  return (
    <div className="tb-stagger flex max-w-3xl flex-col gap-3">
      {groups.map(({ day, items }) => (
        <section className="flex flex-col gap-2 rounded-2xl border bg-card p-3" key={dayKey(day)}>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            {formatLongDay(day, locale)}
            {dayKey(day) === dayKey(today) && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                {t('gantt.today')}
              </span>
            )}
          </h3>
          {items.map((item) => (
            <React.Fragment key={item.key}>
              {render ? render(item) : <CalChip full item={item} />}
            </React.Fragment>
          ))}
        </section>
      ))}
    </div>
  )
}
