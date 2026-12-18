'use client'

import {
  ArrowRight,
  CalendarArrowDown,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  Clock3,
  Repeat,
  Sun,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react'
import { jalaaliMonthLength, toGregorian, toJalaali } from 'jalaali-js'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { MonthGrid, type MonthRef } from '@/components/board/MonthGrid'
import { RepeatPanel } from '@/components/board/RepeatPanel'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { localizeDigits } from '@/lib/i18n/digits'
import type { Locale } from '@/lib/i18n/messages'
import {
  describeRecurrence,
  FA_MONTHS,
  ruleForAnchor,
  sameRule,
  type Recurrence,
} from '@/lib/recurrence'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export { FA_MONTHS }
export const FA_DAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] // Iranian weeks start on Saturday
export const EN_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const DEFAULT_HOUR = 8
const HOURS = Array.from({ length: 24 }, (_, h) => h)
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)

const two = (n: number) => String(n).padStart(2, '0')
export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()
export const startOfDay = (date: Date) => {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}
const addDays = (n: number) => {
  const d = startOfDay(new Date())
  d.setDate(d.getDate() + n)
  return d
}
const at = (day: Date, minutes: number) => {
  const d = new Date(day)
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return d
}
const minutesOf = (date: Date) => date.getHours() * 60 + date.getMinutes()
/** Snaps to the 5-minute grid the time picker offers. */
const snap = (minutes: number) => Math.min(Math.round(minutes / 5) * 5, 23 * 60 + 55)

/** Saturday (Persian) or Sunday (English) of the week `date` is in. */
export const weekStart = (date: Date, locale: Locale) => {
  const d = startOfDay(date)
  d.setDate(d.getDate() - (locale === 'fa' ? (d.getDay() + 1) % 7 : d.getDay()))
  return d
}

/** Year/month/day in the viewer's calendar: Jalali in Persian, Gregorian in English. */
export const ymd = (date: Date, locale: Locale) => {
  if (locale === 'fa') {
    const j = toJalaali(date.getFullYear(), date.getMonth() + 1, date.getDate())
    return { d: j.jd, m: j.jm, y: j.jy }
  }
  return { d: date.getDate(), m: date.getMonth() + 1, y: date.getFullYear() }
}

/** 13:00 (Persian digits in Persian). */
export const formatTime = (minutes: number, locale: Locale) =>
  localizeDigits(`${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`, locale)

const weekday = (date: Date, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { weekday: 'long' }).format(date)

/** "شنبه ۲۸ آذر" / "Saturday, Dec 19" — with the year only when it is not this year. */
export const formatLongDay = (date: Date, locale: Locale) => {
  const { d, m, y } = ymd(date, locale)
  const otherYear = y !== ymd(new Date(), locale).y
  if (locale === 'fa')
    return `${weekday(date, locale)} ${localizeDigits(String(d), locale)} ${FA_MONTHS[m - 1]}${otherYear ? ` ${localizeDigits(String(y), locale)}` : ''}`
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)
  return `${weekday(date, locale)}, ${month} ${d}${otherYear ? ` ${y}` : ''}`
}

/**
 * How a due date reads on cards and on the chip: "پنجشنبه - ۱۳:۰۰" in the current week (from
 * Saturday in Persian), "شنبه ۲۸ آذر - ۱۴:۰۰" for any other week.
 */
export const dueLabel = (date: Date, locale: Locale) => {
  const thisWeek = weekStart(date, locale).getTime() === weekStart(new Date(), locale).getTime()
  return `${thisWeek ? weekday(date, locale) : formatLongDay(date, locale)} - ${formatTime(minutesOf(date), locale)}`
}

/** Every day cell of one month view, with leading blanks so the week starts right. */
export const monthDays = (y: number, m: number, locale: Locale) => {
  const days: Date[] = []
  if (locale === 'fa') {
    const length = jalaaliMonthLength(y, m)
    for (let d = 1; d <= length; d++) {
      const g = toGregorian(y, m, d)
      days.push(new Date(g.gy, g.gm - 1, g.gd))
    }
  } else {
    const length = new Date(y, m, 0).getDate()
    for (let d = 1; d <= length; d++) days.push(new Date(y, m - 1, d))
  }
  const first = days[0]!.getDay() // 0 = Sunday
  const lead = locale === 'fa' ? (first + 1) % 7 : first
  return { days, lead }
}

export const monthTitle = (y: number, m: number, locale: Locale) =>
  locale === 'fa'
    ? `${FA_MONTHS[m - 1]} ${localizeDigits(String(y), locale)}`
    : new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
        new Date(y, m - 1, 1),
      )

const footButton = 'min-h-10 cursor-pointer rounded-xl px-4 text-sm font-semibold transition-colors'
const primaryButton = cn(
  footButton,
  'bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-default disabled:opacity-40',
)

// Wheel geometry: a 144px (h-36) window of 36px (h-9) rows, padded by (144 − 36) / 2 so row i
// sits exactly in the middle band when scrollTop = i × ROW.
const ROW = 36

/**
 * One scrolling column of the time wheel. The middle band is the selection: scrolling picks the
 * row that comes to rest in it, and clicking a row scrolls it there.
 */
const WheelColumn: React.FC<{
  label: string
  onPick: (value: number) => void // eslint-disable-line no-unused-vars
  value: number
  values: number[]
}> = ({ label, onPick, value, values }) => {
  const { locale } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  const placed = useRef(false)
  const index = Math.max(0, values.indexOf(value))
  // The row under the band while scrolling, so the highlight follows the finger.
  const [centered, setCentered] = useState(index)

  useLayoutEffect(() => {
    const el = box.current
    if (!el || Math.round(el.scrollTop / ROW) === index) return setCentered(index)
    el.scrollTo({ behavior: placed.current ? 'smooth' : 'instant', top: index * ROW })
    placed.current = true
    setCentered(index)
  }, [index])
  useEffect(() => () => clearTimeout(settle.current), [])

  const onScroll = () => {
    const el = box.current
    if (!el) return
    const at = Math.min(values.length - 1, Math.max(0, Math.round(el.scrollTop / ROW)))
    setCentered(at)
    clearTimeout(settle.current)
    settle.current = setTimeout(() => values[at] !== value && onPick(values[at]!), 120)
  }

  return (
    <div
      ref={box}
      aria-label={label}
      className="relative h-36 w-16 snap-y snap-mandatory overflow-y-auto overscroll-contain py-[54px] [scrollbar-width:none]"
      onScroll={onScroll}
      role="listbox"
    >
      {values.map((v, i) => (
        <button
          key={v}
          aria-selected={v === value}
          className={cn(
            'grid h-9 w-full cursor-pointer snap-center place-items-center text-base tabular-nums transition-colors',
            i === centered
              ? 'font-medium text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={() => onPick(v)}
          role="option"
          tabIndex={v === value ? 0 : -1}
          type="button"
        >
          {localizeDigits(two(v), locale)}
        </button>
      ))}
    </div>
  )
}

/** Hours and minutes as two scrolling columns, read left to right in both languages. */
const TimeWheel: React.FC<{
  onChange: (minutes: number) => void // eslint-disable-line no-unused-vars
  value: number
}> = ({ onChange, value }) => {
  const { t } = useI18n()
  const hour = Math.floor(value / 60)
  const minute = value % 60
  return (
    <div className="flex justify-center" dir="ltr">
      <div className="relative flex items-center gap-1">
        {/* The selection band: one strip behind both columns, exactly one row high and centred. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/2 h-9 -translate-y-1/2 rounded-xl bg-primary shadow-sm"
        />
        {/* Fade rows towards the edges, like a wheel. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-gradient-to-b from-popover to-transparent"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-10 bg-gradient-to-t from-popover to-transparent"
        />
        <WheelColumn
          label={t('card.due.hour')}
          onPick={(h) => onChange(h * 60 + minute)}
          value={hour}
          values={HOURS}
        />
        <span className="relative text-lg font-semibold text-primary-foreground">:</span>
        <WheelColumn
          label={t('card.due.minute')}
          onPick={(m) => onChange(hour * 60 + m)}
          value={minute}
          values={MINUTES}
        />
      </div>
    </div>
  )
}

/** A quick row's time: opens the time wheel; "Done" sets that day at that time. */
const TimeButton: React.FC<{
  minutes: number
  onPick: (minutes: number) => void // eslint-disable-line no-unused-vars
}> = ({ minutes, onPick }) => {
  const { dir, locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(minutes)
  useEffect(() => {
    if (open) setDraft(snap(minutes))
  }, [open, minutes])
  return (
    // Escape or a click outside closes it without picking.
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={t('card.due.pickTime')}
        className="flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-background px-3 text-xs font-medium tabular-nums shadow-sm transition-colors hover:text-primary"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Clock3 aria-hidden className="size-3.5 text-muted-foreground" />
        {formatTime(minutes, locale)}
        <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-56 p-3"
        dir={dir}
        onClick={(e) => e.stopPropagation()}
        // Focus moving (a surrounding dialog, a view change) must not close it; clicks and Escape do.
        onFocusOutside={(e) => e.preventDefault()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <p className="mb-2 text-center text-sm font-medium">{t('card.due.pickTime')}</p>
        <TimeWheel onChange={setDraft} value={draft} />
        <div className="mt-3 flex gap-2">
          <button
            className={cn(footButton, 'flex-1 hover:bg-muted')}
            onClick={() => setOpen(false)}
            type="button"
          >
            {t('common.cancel')}
          </button>
          <button
            className={cn(primaryButton, 'flex-1')}
            onClick={() => {
              setOpen(false)
              onPick(draft)
            }}
            type="button"
          >
            {t('card.due.done')}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Due date and time. The chip opens quick choices — today, tomorrow, the day after, each with its
 * own time button — and a last row that opens a calendar (Jalali in Persian, Gregorian in English)
 * with a time wheel. Choosing sets the chip's caption; only a choice, "Done" or "Cancel" closes it.
 * `kind="start"` picks a card's start instead: its own captions, and its "clear" resets to the card's
 * creation time (the server puts it back on an empty start).
 */
export const DuePicker: React.FC<{
  /** Caption of the "clear" button instead of "Clear due date". */
  clearLabel?: string
  disabled?: boolean
  kind?: 'due' | 'event' | 'start'
  onChange: (value: null | string) => void // eslint-disable-line no-unused-vars
  /** Header caption instead of the kind's own. */
  title?: string
  /** Own trigger (an icon button, say) instead of the chip. */
  trigger?: React.ReactElement
  value: null | string
  /**
   * Offers a «تکرار» row: the rule is chosen with the date and reported (before `onChange`) when
   * the date is committed or cleared. Without it the picker has no repeat at all.
   */
  repeat?: {
    onChange: (rule: null | Recurrence) => void // eslint-disable-line no-unused-vars
    value: null | Recurrence
  }
}> = ({ clearLabel, disabled, kind = 'due', onChange, repeat, title, trigger, value }) => {
  const { dir, locale, t } = useI18n()
  const isStart = kind === 'start'
  const isEvent = kind === 'event'
  const ChipIcon = isStart ? CalendarArrowDown : CalendarClock
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'custom' | 'quick' | 'repeat'>('quick')
  // Where the repeat view returns to, and the rule chosen so far (committed with the date).
  const [repeatFrom, setRepeatFrom] = useState<'custom' | 'quick'>('quick')
  const [draftRepeat, setDraftRepeat] = useState<null | Recurrence>(repeat?.value ?? null)
  const current = value ? new Date(value) : null

  // Quick rows: today's default is the next full hour, the other days start at 08:00.
  const quick = useMemo(() => {
    const nextHour = Math.min(new Date().getHours() + 1, 23) * 60
    return [
      { day: addDays(0), icon: Sunrise, label: t('card.new.today'), time: nextHour },
      { day: addDays(1), icon: Sun, label: t('card.new.tomorrow'), time: DEFAULT_HOUR * 60 },
      { day: addDays(2), icon: Sunset, label: t('card.new.dayAfter'), time: DEFAULT_HOUR * 60 },
    ]
  }, [t, open]) // eslint-disable-line react-hooks/exhaustive-deps

  // The calendar view keeps a draft until "Done".
  const [draftDay, setDraftDay] = useState<Date | null>(null)
  const [draftTime, setDraftTime] = useState(DEFAULT_HOUR * 60)
  const [month, setMonth] = useState<MonthRef>(() => ymd(new Date(), locale))

  useEffect(() => {
    if (!open) return
    setView('quick')
    setDraftRepeat(repeat?.value ?? null)
    setDraftDay(current ? startOfDay(current) : null)
    setDraftTime(current ? snap(minutesOf(current)) : DEFAULT_HOUR * 60)
    setMonth(ymd(current ?? new Date(), locale))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (date: Date) => {
    if (repeat) {
      const rule = draftRepeat && current ? ruleForAnchor(draftRepeat, current, date) : draftRepeat
      if (!sameRule(rule, repeat.value)) repeat.onChange(rule)
    }
    onChange(date.toISOString())
    setOpen(false)
  }

  const today = startOfDay(new Date())
  const thisMonth = ymd(today, locale)
  // The date a rule is described against: the draft in the calendar, else the current value.
  const anchor =
    repeatFrom === 'custom' && draftDay
      ? at(draftDay, draftTime)
      : (current ?? at(today, DEFAULT_HOUR * 60))
  const repeatChanged = !!repeat && !sameRule(draftRepeat, repeat.value)

  const repeatRow = repeat && (
    <button
      className={cn(
        'group flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl border px-3 text-start transition-colors',
        draftRepeat
          ? 'border-primary/40 bg-primary/10'
          : 'border-transparent bg-muted/50 hover:border-primary/30 hover:bg-primary/5',
      )}
      onClick={() => {
        setRepeatFrom(view === 'custom' ? 'custom' : 'quick')
        setView('repeat')
      }}
      type="button"
    >
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-xl transition-colors',
          draftRepeat
            ? 'bg-primary text-primary-foreground'
            : 'bg-background text-muted-foreground group-hover:text-primary',
        )}
      >
        <Repeat aria-hidden className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium">{t('repeat.title')}</span>
        <span
          className={cn('truncate text-xs', draftRepeat ? 'text-primary' : 'text-muted-foreground')}
        >
          {draftRepeat ? describeRecurrence(draftRepeat, anchor, locale, t) : t('repeat.none')}
        </span>
      </span>
      <ChevronLeft aria-hidden className="size-4 text-muted-foreground ltr:rotate-180" />
    </button>
  )

  return (
    // Closes on a choice, Done, Cancel, Escape or a click outside.
    <Popover onOpenChange={setOpen} open={open}>
      {trigger ? (
        <PopoverTrigger asChild disabled={disabled}>
          {trigger}
        </PopoverTrigger>
      ) : (
        <PopoverTrigger
          className={cn(
            'flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors disabled:cursor-default max-sm:h-7 max-sm:gap-1 max-sm:px-2.5 max-sm:text-[0.7rem]',
            current
              ? 'bg-primary/10 text-primary hover:bg-primary/15'
              : 'bg-muted text-muted-foreground hover:text-foreground',
          )}
          disabled={disabled}
        >
          <ChipIcon aria-hidden className="size-4" />
          {current
            ? dueLabel(current, locale)
            : t(isEvent ? 'calendar.reminder.date' : isStart ? 'card.new.start' : 'card.new.due')}
          {repeat?.value && <Repeat aria-label={t('repeat.title')} className="size-3.5" />}
        </PopoverTrigger>
      )}
      <PopoverContent
        align="start"
        className="w-[22rem] max-w-[calc(100vw-2rem)] p-0"
        collisionPadding={8}
        dir={dir}
        // Focus moving (a surrounding dialog, a view change) must not close it; clicks and Escape do.
        onFocusOutside={(e) => e.preventDefault()}
      >
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b bg-popover px-4 py-3">
          {view !== 'quick' && (
            <button
              aria-label={t('card.due.back')}
              className="-ms-1.5 grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-muted"
              onClick={() => setView(view === 'repeat' ? repeatFrom : 'quick')}
              type="button"
            >
              <ArrowRight aria-hidden className="size-4 ltr:rotate-180" />
            </button>
          )}
          <h3 className="flex-1 text-sm font-semibold">
            {view === 'repeat'
              ? t('repeat.title')
              : view === 'custom'
                ? t('card.due.custom')
                : (title ??
                  t(
                    isEvent
                      ? 'calendar.reminder.date'
                      : isStart
                        ? 'card.start.title'
                        : 'card.due.title',
                  ))}
          </h3>
          {view === 'custom' && (
            <button
              className="min-h-8 cursor-pointer rounded-full bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15"
              onClick={() => {
                setMonth(thisMonth)
                setDraftDay(today)
              }}
              type="button"
            >
              {t('card.new.today')}
            </button>
          )}
        </header>

        {view === 'repeat' ? (
          <RepeatPanel
            anchor={anchor}
            onCancel={() => setView(repeatFrom)}
            onPick={(rule) => {
              setDraftRepeat(rule)
              setView(repeatFrom)
            }}
            value={draftRepeat}
          />
        ) : view === 'quick' ? (
          <div className="flex flex-col gap-2 p-3">
            {quick.map(({ day, icon: Icon, label, time }) => {
              const active = current && sameDay(current, day)
              const minutes = active ? minutesOf(current) : time
              return (
                <div
                  key={label}
                  className={cn(
                    'group flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-3 transition-colors',
                    active
                      ? 'border-primary/40 bg-primary/10'
                      : 'border-transparent bg-muted/50 hover:border-primary/30 hover:bg-primary/5',
                  )}
                  onClick={() => commit(at(day, minutes))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      commit(at(day, minutes))
                    }
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <span
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-xl transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-background text-muted-foreground group-hover:text-primary',
                    )}
                  >
                    <Icon aria-hidden className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium">{label}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {formatLongDay(day, locale)}
                    </span>
                  </span>
                  <TimeButton minutes={minutes} onPick={(m) => commit(at(day, m))} />
                </div>
              )
            })}

            <button
              className="group flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border border-transparent bg-muted/50 px-3 text-start transition-colors hover:border-primary/30 hover:bg-primary/5"
              onClick={() => setView('custom')}
              type="button"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-background text-muted-foreground transition-colors group-hover:text-primary">
                <CalendarDays aria-hidden className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium">{t('card.due.custom')}</span>
                <span className="text-xs text-muted-foreground">{t('card.due.customHint')}</span>
              </span>
              <ChevronLeft aria-hidden className="size-4 text-muted-foreground ltr:rotate-180" />
            </button>

            {repeatRow}

            <div className="mt-1 flex items-center justify-between gap-2">
              {current ? (
                <button
                  className={cn(
                    footButton,
                    'flex items-center gap-1 px-3 text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                  onClick={() => {
                    if (repeat?.value) repeat.onChange(null)
                    onChange(null)
                    setOpen(false)
                  }}
                  type="button"
                >
                  <X aria-hidden className="size-4" />
                  {clearLabel ?? t(isStart ? 'card.start.reset' : 'card.new.clearDue')}
                </button>
              ) : (
                <span />
              )}
              <span className="flex gap-1">
                <button
                  className={cn(footButton, 'hover:bg-muted')}
                  onClick={() => setOpen(false)}
                  type="button"
                >
                  {t('common.cancel')}
                </button>
                {/* Only the repeat changed: keep the date, save the rule. */}
                {repeatChanged && current && (
                  <button className={primaryButton} onClick={() => commit(current)} type="button">
                    {t('card.due.done')}
                  </button>
                )}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col">
            <div className="p-3">
              <MonthGrid month={month} onMonth={setMonth} onPick={setDraftDay} value={draftDay} />
            </div>
            {repeat && <div className="px-3 pb-3">{repeatRow}</div>}

            <div className="flex items-center gap-3 border-t px-4 py-2">
              <span className="flex flex-col gap-1">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Clock3 aria-hidden className="size-3.5" />
                  {t('card.due.time')}
                </span>
                <span className="text-2xl font-semibold tabular-nums">
                  {formatTime(draftTime, locale)}
                </span>
              </span>
              <div className="flex-1">
                <TimeWheel onChange={setDraftTime} value={draftTime} />
              </div>
            </div>

            {/* Always in view: the date and time above scroll under it on a short screen. */}
            <div className="sticky bottom-0 z-10 flex items-center gap-2 border-t bg-popover p-3">
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-primary">
                {draftDay ? dueLabel(at(draftDay, draftTime), locale) : ''}
              </span>
              <button
                className={cn(footButton, 'hover:bg-muted')}
                onClick={() => setOpen(false)}
                type="button"
              >
                {t('common.cancel')}
              </button>
              <button
                className={primaryButton}
                disabled={!draftDay}
                onClick={() => draftDay && commit(at(draftDay, draftTime))}
                type="button"
              >
                {t('card.due.done')}
              </button>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
