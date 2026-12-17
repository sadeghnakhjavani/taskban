'use client'

import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import React, { useState } from 'react'

import {
  EN_DAYS,
  FA_DAYS,
  FA_MONTHS,
  monthDays,
  startOfDay,
  weekStart,
  ymd,
} from '@/components/board/DuePicker'
import { dayKey, monthGrid, shiftDays } from '@/lib/calendar'
import { localizeDigits } from '@/lib/i18n/digits'
import type { Locale } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** The day `d` of month `m` (clamped to its length) in the viewer's calendar. */
export const dateOf = (y: number, m: number, d: number, locale: Locale) => {
  const year = y + Math.floor((m - 1) / 12)
  const month = ((((m - 1) % 12) + 12) % 12) + 1
  const { days } = monthDays(year, month, locale)
  return days[Math.min(Math.max(d, 1), days.length) - 1]!
}

/** "چهارشنبه ۲۵ آذر ۱۴۰۵" / "Wed, Dec 16, 2026". */
const dayTitle = (day: Date, locale: Locale) => {
  if (locale !== 'fa')
    return new Intl.DateTimeFormat('en-US', {
      day: 'numeric',
      month: 'short',
      weekday: 'short',
      year: 'numeric',
    }).format(day)
  const { d, m, y } = ymd(day, locale)
  const weekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).format(day)
  return `${weekday} ${localizeDigits(String(d), locale)} ${FA_MONTHS[m - 1]} ${localizeDigits(String(y), locale)}`
}

export type JumpFormat = 'day' | 'full' | 'month' | 'week'

/** The title for each view: the month and year, the week's span and year, or the weekday, month and day. */
export const titleOf = (day: Date, locale: Locale, format: JumpFormat) => {
  if (format === 'full') return dayTitle(day, locale)
  const n = (v: number) => localizeDigits(String(v), locale)
  const name = (m: number) =>
    locale === 'fa'
      ? FA_MONTHS[m - 1]!
      : new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(2000, m - 1, 1))
  const { d, m, y } = ymd(day, locale)
  if (format === 'month') return `${name(m)} ${n(y)}`
  if (format === 'day') {
    const weekday = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
      weekday: locale === 'fa' ? 'long' : 'short',
    }).format(day)
    return locale === 'fa' ? `${weekday} ${n(d)} ${name(m)}` : `${weekday}, ${name(m)} ${d}`
  }
  const from = ymd(weekStart(day, locale), locale)
  const to = ymd(shiftDays(weekStart(day, locale), 6), locale)
  if (locale === 'fa') {
    const start =
      from.y !== to.y
        ? `${n(from.d)} ${name(from.m)} ${n(from.y)}`
        : from.m !== to.m
          ? `${n(from.d)} ${name(from.m)}`
          : n(from.d)
    return `${start} تا ${n(to.d)} ${name(to.m)} ${n(to.y)}`
  }
  const start =
    from.y !== to.y
      ? `${name(from.m)} ${from.d}, ${from.y}`
      : from.m !== to.m
        ? `${name(from.m)} ${from.d}`
        : `${name(from.m)} ${from.d}`
  const end = from.m === to.m && from.y === to.y ? `${to.d}` : `${name(to.m)} ${to.d}`
  return `${start} – ${end}, ${to.y}`
}

/** Years on one page of the year list. */
const YEARS = 12

/** The shown day as a title; a press opens a picker of its day, month and year. */
export const DateJump: React.FC<{
  className?: string
  day: Date
  /** What the title says; the picker is the same. */
  format?: JumpFormat
  now: Date
  onPick: (day: Date) => void
}> = ({ className, day, format = 'full', now, onPick }) => {
  const { dir, locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'day' | 'month' | 'year'>('day')
  const picked = ymd(day, locale)
  const today = startOfDay(now)
  const current = ymd(today, locale)
  /** The month the picker shows, before a day is picked. */
  const [at, setAt] = useState({ m: picked.m, y: picked.y })
  const digits = (n: number) => localizeDigits(String(n), locale)
  const monthName = (m: number, style: 'long' | 'short') =>
    locale === 'fa'
      ? FA_MONTHS[m - 1]!
      : new Intl.DateTimeFormat('en-US', { month: style }).format(new Date(2000, m - 1, 1))
  const firstYear = at.y - (at.y % YEARS)
  const step = (delta: number) =>
    setAt(({ m, y }) => {
      if (view === 'month') return { m, y: y + delta }
      if (view === 'year') return { m, y: y + delta * YEARS }
      const next = m + delta
      return next < 1 ? { m: 12, y: y - 1 } : next > 12 ? { m: 1, y: y + 1 } : { m: next, y }
    })
  const pick = (date: Date) => {
    onPick(date)
    setOpen(false)
  }
  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight
  const stepButton =
    'grid size-9 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground'
  const headButton = (on: boolean) =>
    cn(
      'flex h-9 cursor-pointer items-center gap-1 rounded-xl px-2 text-base font-semibold tabular-nums hover:bg-muted',
      on && 'bg-primary/10 text-primary hover:bg-primary/10',
    )
  const option = (isPicked: boolean, isNow: boolean) =>
    cn(
      'h-10 cursor-pointer rounded-xl text-sm font-medium tabular-nums transition-colors hover:bg-muted',
      isNow && 'text-primary ring-1 ring-primary/40 ring-inset',
      isPicked && 'bg-primary text-primary-foreground hover:bg-primary',
    )
  const stepLabel = {
    day: ['calendar.prev', 'calendar.next'],
    month: ['calendar.prevYear', 'calendar.nextYear'],
    year: ['calendar.prevYears', 'calendar.nextYears'],
  } as const

  return (
    <Popover
      onOpenChange={(next) => {
        if (next) {
          setAt({ m: picked.m, y: picked.y })
          setView('day')
        }
        setOpen(next)
      }}
      open={open}
    >
      <PopoverTrigger asChild>
        <button
          aria-label={`${titleOf(day, locale, format)}، ${t('calendar.jump')}`}
          className={cn(
            'flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl px-2 font-medium whitespace-nowrap transition-colors hover:bg-muted',
            className,
          )}
          type="button"
        >
          <span
            aria-live="polite"
            className="tb-page inline-block"
            key={titleOf(day, locale, format)}
          >
            {titleOf(day, locale, format)}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-80 max-w-[calc(100vw-1rem)] p-3" dir={dir}>
        <div className="mb-2 flex items-center justify-between">
          <button
            aria-label={t(stepLabel[view][0])}
            className={stepButton}
            onClick={() => step(-1)}
            type="button"
          >
            <Prev aria-hidden className="size-4" />
          </button>
          <div className="flex items-center gap-1">
            <button
              aria-expanded={view === 'month'}
              className={headButton(view === 'month')}
              onClick={() => setView(view === 'month' ? 'day' : 'month')}
              type="button"
            >
              {monthName(at.m, 'long')}
              <ChevronDown aria-hidden className="size-3.5 opacity-60" />
            </button>
            <button
              aria-expanded={view === 'year'}
              className={headButton(view === 'year')}
              onClick={() => setView(view === 'year' ? 'day' : 'year')}
              type="button"
            >
              {digits(at.y)}
              <ChevronDown aria-hidden className="size-3.5 opacity-60" />
            </button>
          </div>
          <button
            aria-label={t(stepLabel[view][1])}
            className={stepButton}
            onClick={() => step(1)}
            type="button"
          >
            <Next aria-hidden className="size-4" />
          </button>
        </div>
        {view === 'day' && (
          <div className="grid grid-cols-7 justify-items-center gap-y-0.5 text-center">
            {(locale === 'fa' ? FA_DAYS : EN_DAYS).map((name) => (
              <span className="py-1 text-xs text-muted-foreground" key={name}>
                {name}
              </span>
            ))}
            {monthGrid(at.y, at.m, locale).map((date) => {
              const { d, m } = ymd(date, locale)
              const isPicked = dayKey(date) === dayKey(day)
              return (
                <button
                  aria-label={dayTitle(date, locale)}
                  aria-pressed={isPicked}
                  className={cn(
                    option(isPicked, dayKey(date) === dayKey(today)),
                    'size-10 rounded-full',
                    m !== at.m && !isPicked && 'text-muted-foreground/50',
                  )}
                  key={dayKey(date)}
                  onClick={() => pick(date)}
                  type="button"
                >
                  {digits(d)}
                </button>
              )
            })}
          </div>
        )}
        {view === 'month' && (
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <button
                aria-pressed={m === at.m}
                className={option(m === at.m, at.y === current.y && m === current.m)}
                key={m}
                onClick={() => {
                  setAt({ m, y: at.y })
                  setView('day')
                }}
                type="button"
              >
                {monthName(m, 'short')}
              </button>
            ))}
          </div>
        )}
        {view === 'year' && (
          <div className="grid grid-cols-3 gap-1.5">
            {Array.from({ length: YEARS }, (_, i) => firstYear + i).map((y) => (
              <button
                aria-pressed={y === at.y}
                className={option(y === at.y, y === current.y)}
                key={y}
                onClick={() => {
                  setAt({ m: at.m, y })
                  setView('month')
                }}
                type="button"
              >
                {digits(y)}
              </button>
            ))}
          </div>
        )}
        <button
          className="mt-2 h-9 w-full cursor-pointer rounded-xl text-sm font-semibold text-primary hover:bg-primary/10"
          onClick={() => pick(today)}
          type="button"
        >
          {t('gantt.today')}
        </button>
      </PopoverContent>
    </Popover>
  )
}
