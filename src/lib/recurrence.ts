/**
 * Repeat rules shared by reminders, notes, tasks and meetings. Pure (no React, no Payload), so the
 * server and every browser expand a rule the same way: days are Tehran days (Iran has had no
 * daylight saving since 2022), months and years follow the rule's calendar (Jalali or Gregorian).
 *
 * A rule is relative to its anchor (the record's first start or due): missing weekdays, day of the
 * month or nth weekday are taken from the anchor, so moving the date keeps the rule meaningful.
 */
import jalaali from 'jalaali-js'

// A default import: the package is CommonJS, and the Payload CLI loads this file as plain ESM.
const { jalaaliMonthLength, toGregorian, toJalaali } = jalaali

import type { Locale, MessageKey } from '@/lib/i18n/messages'

export type Freq = 'daily' | 'monthly' | 'weekly' | 'yearly'
export type Recurrence = {
  /** Months and years (and the week start) follow this calendar. */
  calendar: 'gregorian' | 'jalali'
  /** At most this many occurrences, counted from the anchor (removed ones included). */
  count?: null | number
  freq: Freq
  interval: number
  /** Weekly: 0 = Saturday … 6 = Friday; empty means the anchor's weekday. */
  byWeekday?: number[]
  /** Monthly: the anchor's day of the month, or its nth weekday ("last Thursday"). */
  monthMode?: 'day' | 'nth'
  /** Monthly by weekday: 1–4, or -1 for the last; defaults to the anchor's. */
  nth?: number
  /** No occurrence after this instant (ISO). */
  until?: null | string
}

export type Translate = (key: MessageKey, vars?: Record<string, number | string>) => string

export const DAY = 86_400_000
export const TEHRAN = 3.5 * 3_600_000
const MAX_STEPS = 20_000

export const FA_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
]
export const FA_MONTHS_LATIN = [
  'Farvardin',
  'Ordibehesht',
  'Khordad',
  'Tir',
  'Mordad',
  'Shahrivar',
  'Mehr',
  'Aban',
  'Azar',
  'Dey',
  'Bahman',
  'Esfand',
]
/** Indexed from Saturday. */
export const WEEKDAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const WEEKDAYS_EN = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
/** Iranian working days: Saturday to Wednesday. */
export const WORKDAYS = [0, 1, 2, 3, 4]

// ---------------------------------------------------------------------------------------------
// Tehran days

/** Days since 1970-01-01 of the Tehran day `date` falls on. */
export const tehranDay = (date: Date | number) =>
  Math.floor((Number(date) + TEHRAN) / DAY)
/** Milliseconds since Tehran midnight. */
const tehranTime = (date: Date | number) => (((Number(date) + TEHRAN) % DAY) + DAY) % DAY
/** Minutes since Tehran midnight. */
export const tehranMinutes = (date: Date | number) => Math.floor(tehranTime(date) / 60_000)
/** 0 = Saturday … 6 = Friday (1970-01-01 was a Thursday). */
export const weekdayOf = (day: number) => (((day + 5) % 7) + 7) % 7
const instant = (day: number, time: number) => new Date(day * DAY + time - TEHRAN)

const gregorianOf = (day: number) => {
  const d = new Date(day * DAY)
  return { d: d.getUTCDate(), m: d.getUTCMonth() + 1, y: d.getUTCFullYear() }
}
const dayOfGregorian = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / DAY)
const gregorianLength = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Year/month/day of a Tehran day in the given calendar. */
export const dateIn = (day: number, calendar: Recurrence['calendar']) => {
  const g = gregorianOf(day)
  if (calendar === 'gregorian') return g
  const j = toJalaali(g.y, g.m, g.d)
  return { d: j.jd, m: j.jm, y: j.jy }
}
const dayOf = (y: number, m: number, d: number, calendar: Recurrence['calendar']) => {
  if (calendar === 'gregorian') return dayOfGregorian(y, m, d)
  const g = toGregorian(y, m, d)
  return dayOfGregorian(g.gy, g.gm, g.gd)
}
export const monthLength = (y: number, m: number, calendar: Recurrence['calendar']) =>
  calendar === 'gregorian' ? gregorianLength(y, m) : jalaaliMonthLength(y, m)
/** Adds whole months to a year/month pair. */
const addMonths = (y: number, m: number, n: number) => {
  const index = y * 12 + (m - 1) + n
  return { m: (index % 12) + 1, y: Math.floor(index / 12) }
}
/** Position of a weekday in the rule's week (Saturday-first for Jalali, Sunday-first otherwise). */
const weekPos = (weekday: number, calendar: Recurrence['calendar']) =>
  calendar === 'jalali' ? weekday : (weekday + 6) % 7

/** The anchor's nth weekday of its month: 1–4, or -1 for a fifth one (the last). */
export const nthOf = (day: number, calendar: Recurrence['calendar']) => {
  const n = Math.ceil(dateIn(day, calendar).d / 7)
  return n >= 5 ? -1 : n
}
/** The day of the nth (or last) `weekday` in a month, or null when it has none. */
const nthWeekdayIn = (
  y: number,
  m: number,
  weekday: number,
  nth: number,
  calendar: Recurrence['calendar'],
) => {
  const first = dayOf(y, m, 1, calendar)
  const length = monthLength(y, m, calendar)
  if (nth === -1) {
    const last = first + length - 1
    return last - ((weekdayOf(last) - weekday + 7) % 7)
  }
  const day = first + ((weekday - weekdayOf(first) + 7) % 7) + (nth - 1) * 7
  return day < first + length ? day : null
}

// ---------------------------------------------------------------------------------------------
// Rules

const FREQS: Freq[] = ['daily', 'weekly', 'monthly', 'yearly']

/** A stored rule as a clean `Recurrence`, or null when there is none or it is malformed. */
export const parseRecurrence = (value: unknown): null | Recurrence => {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (!FREQS.includes(v.freq as Freq)) return null
  const interval = Math.max(1, Math.min(99, Math.floor(Number(v.interval) || 1)))
  const rule: Recurrence = {
    calendar: v.calendar === 'gregorian' ? 'gregorian' : 'jalali',
    freq: v.freq as Freq,
    interval,
  }
  if (rule.freq === 'weekly' && Array.isArray(v.byWeekday)) {
    const days = [...new Set(v.byWeekday.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    if (days.length) rule.byWeekday = days.sort((a, b) => a - b)
  }
  if (rule.freq === 'monthly' && v.monthMode === 'nth') {
    rule.monthMode = 'nth'
    const nth = Number(v.nth)
    if ([1, 2, 3, 4, -1].includes(nth)) rule.nth = nth
  }
  if (typeof v.until === 'string' && !Number.isNaN(Date.parse(v.until))) rule.until = new Date(v.until).toISOString()
  const count = Math.floor(Number(v.count))
  if (count >= 1) rule.count = Math.min(count, 999)
  return rule
}

/** Throws (with a message for the API) when a submitted rule is not usable. */
export const validateRecurrence = (value: unknown): null | Recurrence => {
  if (value === null || value === undefined) return null
  const rule = parseRecurrence(value)
  if (!rule) throw new Error('Invalid repeat rule.')
  return rule
}

export const sameRule = (a: null | Recurrence | undefined, b: null | Recurrence | undefined) =>
  JSON.stringify(parseRecurrence(a)) === JSON.stringify(parseRecurrence(b))

/**
 * Every occurrence of the rule in order, starting with the anchor itself (when it fits the rule).
 * Unbounded rules stop after MAX_STEPS steps.
 */
function* iterate(rule: Recurrence, anchor: Date): Generator<Date> {
  const first = tehranDay(anchor)
  const time = tehranTime(anchor)
  const until = rule.until ? Date.parse(rule.until) : Infinity
  let emitted = 0
  const emit = function* (day: number) {
    const at = instant(day, time)
    if (at.getTime() > until) return false
    if (rule.count && emitted >= rule.count) return false
    emitted++
    yield at
    return true
  }
  const { calendar, interval } = rule

  if (rule.freq === 'daily') {
    for (let k = 0; k < MAX_STEPS; k++) if (!(yield* emit(first + k * interval))) return
    return
  }
  if (rule.freq === 'weekly') {
    const days = (rule.byWeekday?.length ? rule.byWeekday : [weekdayOf(first)])
      .map((w) => weekPos(w, calendar))
      .sort((a, b) => a - b)
    const weekStart = first - weekPos(weekdayOf(first), calendar)
    for (let w = 0; w < MAX_STEPS; w++) {
      const start = weekStart + w * 7 * interval
      for (const pos of days) {
        const day = start + pos
        if (day < first) continue
        if (!(yield* emit(day))) return
      }
    }
    return
  }
  const a = dateIn(first, calendar)
  if (rule.freq === 'monthly') {
    const weekday = weekdayOf(first)
    const nth = rule.nth ?? nthOf(first, calendar)
    for (let k = 0; k < MAX_STEPS; k++) {
      const { m, y } = addMonths(a.y, a.m, k * interval)
      const day =
        rule.monthMode === 'nth'
          ? nthWeekdayIn(y, m, weekday, nth, calendar)
          : dayOf(y, m, Math.min(a.d, monthLength(y, m, calendar)), calendar)
      if (day === null || day < first) continue
      if (!(yield* emit(day))) return
    }
    return
  }
  // yearly: the anchor's month and day; a day the year lacks falls on the month's last day.
  for (let k = 0; k < MAX_STEPS / 12; k++) {
    const y = a.y + k * interval
    if (!(yield* emit(dayOf(y, a.m, Math.min(a.d, monthLength(y, a.m, calendar)), calendar)))) return
  }
}

/** Tehran-day keys of removed occurrences, for matching whatever time of day they had. */
const removedDays = (exceptions?: null | unknown) =>
  new Set(
    (Array.isArray(exceptions) ? exceptions : [])
      .filter((e): e is string => typeof e === 'string' && !Number.isNaN(Date.parse(e)))
      .map((e) => tehranDay(Date.parse(e))),
  )

/** Removed occurrences as clean ISO strings, once each, at most 500. */
export const cleanExceptions = (value: unknown): string[] =>
  [
    ...new Set(
      (Array.isArray(value) ? value : [])
        .filter((e): e is string => typeof e === 'string' && !Number.isNaN(Date.parse(e)))
        .map((e) => new Date(e).toISOString()),
    ),
  ].slice(-500)

/** Occurrences starting in [from, to), without the removed ones; at most `limit`. */
export const occurrences = (
  rule: Recurrence,
  anchor: Date | string,
  from: Date | number,
  to: Date | number,
  options: { exceptions?: unknown; limit?: number } = {},
): Date[] => {
  const removed = removedDays(options.exceptions)
  const limit = options.limit ?? 500
  const out: Date[] = []
  for (const at of iterate(rule, new Date(anchor))) {
    const ms = at.getTime()
    if (ms >= Number(to)) break
    if (ms < Number(from) || removed.has(tehranDay(ms))) continue
    out.push(at)
    if (out.length >= limit) break
  }
  return out
}

/** The first occurrence strictly after `after`, or null when the rule has ended. */
export const nextOccurrence = (
  rule: Recurrence,
  anchor: Date | string,
  after: Date | number,
  exceptions?: unknown,
): Date | null => {
  const removed = removedDays(exceptions)
  for (const at of iterate(rule, new Date(anchor))) {
    if (at.getTime() > Number(after) && !removed.has(tehranDay(at))) return at
  }
  return null
}

/** The last occurrence of a bounded rule (for range queries), or null when it never ends. */
export const ruleEnd = (rule: Recurrence, anchor: Date | string): Date | null => {
  if (!rule.until && !rule.count) return null
  let last: Date | null = null
  for (const at of iterate(rule, new Date(anchor))) last = at
  return last ?? new Date(anchor)
}

// ---------------------------------------------------------------------------------------------
// Words

const weekdayName = (w: number, locale: Locale) => (locale === 'fa' ? WEEKDAYS_FA : WEEKDAYS_EN)[w]!
const shortWeekday = (w: number, locale: Locale) =>
  locale === 'fa' ? WEEKDAYS_FA[w]! : WEEKDAYS_EN[w]!.slice(0, 3)
const monthName = (m: number, calendar: Recurrence['calendar'], locale: Locale) =>
  calendar === 'jalali'
    ? (locale === 'fa' ? FA_MONTHS : FA_MONTHS_LATIN)[m - 1]!
    : new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { month: 'long', timeZone: 'UTC' }).format(
        new Date(Date.UTC(2001, m - 1, 1)),
      )
const digits = (n: number, locale: Locale) => (locale === 'fa' ? n.toLocaleString('fa-IR') : String(n))
/** "۲۹ اسفند ۱۴۰۵" / "Mar 19, 2027" for an `until` date, in the rule's calendar. */
const dayText = (date: Date, calendar: Recurrence['calendar'], locale: Locale, withYear = true) => {
  const { d, m, y } = dateIn(tehranDay(date), calendar)
  const month = monthName(m, calendar, locale)
  if (locale === 'fa') return `${digits(d, locale)} ${month}${withYear ? ` ${digits(y, locale)}` : ''}`
  return `${month} ${d}${withYear ? `, ${y}` : ''}`
}

const isWorkdays = (days?: number[]) => days?.length === 5 && WORKDAYS.every((d) => days.includes(d))

/** "هر هفته، شنبه و دوشنبه، تا ۲۹ اسفند" — the rule in words. */
export const describeRecurrence = (
  rule: Recurrence,
  anchor: Date | string,
  locale: Locale,
  t: Translate,
): string => {
  const first = tehranDay(new Date(anchor))
  const n = rule.interval
  const { calendar } = rule
  let text: string
  if (rule.freq === 'daily') text = n === 1 ? t('repeat.daily') : t('repeat.everyNDays', { n })
  else if (rule.freq === 'weekly') {
    const days = rule.byWeekday?.length ? rule.byWeekday : [weekdayOf(first)]
    if (n === 1 && isWorkdays(days)) text = t('repeat.workdays')
    else if (n === 1 && days.length === 7) text = t('repeat.daily')
    else {
      const names = [...days]
        .sort((a, b) => weekPos(a, calendar) - weekPos(b, calendar))
        .map((w) => (days.length > 2 ? shortWeekday(w, locale) : weekdayName(w, locale)))
        .join(locale === 'fa' ? '، ' : ', ')
      text = n === 1 ? t('repeat.weekly', { days: names }) : t('repeat.everyNWeeks', { days: names, n })
    }
  } else if (rule.freq === 'monthly') {
    if (rule.monthMode === 'nth') {
      const nth = t(`repeat.nth.${rule.nth ?? nthOf(first, calendar)}` as MessageKey)
      const day = weekdayName(weekdayOf(first), locale)
      text = n === 1 ? t('repeat.monthlyNth', { day, nth }) : t('repeat.everyNMonthsNth', { day, n, nth })
    } else {
      const d = dateIn(first, calendar).d
      text = n === 1 ? t('repeat.monthlyDay', { d }) : t('repeat.everyNMonthsDay', { d, n })
    }
  } else {
    const date = dayText(new Date(anchor), calendar, locale, false)
    text = n === 1 ? t('repeat.yearly', { date }) : t('repeat.everyNYears', { date, n })
  }
  if (rule.until) text += t('repeat.untilSuffix', { date: dayText(new Date(rule.until), calendar, locale) })
  else if (rule.count) text += t('repeat.countSuffix', { n: rule.count })
  return text
}

export type Preset = { key: string; label: string; rule: Recurrence }

/** The quick choices for a date: every day, workdays, its weekday, its day of month, … */
export const presetsFor = (anchor: Date | string, locale: Locale, t: Translate): Preset[] => {
  const calendar: Recurrence['calendar'] = locale === 'fa' ? 'jalali' : 'gregorian'
  const first = tehranDay(new Date(anchor))
  const rules: [string, Recurrence][] = [
    ['daily', { calendar, freq: 'daily', interval: 1 }],
    ['workdays', { byWeekday: WORKDAYS, calendar, freq: 'weekly', interval: 1 }],
    ['weekly', { calendar, freq: 'weekly', interval: 1 }],
    ['monthly', { calendar, freq: 'monthly', interval: 1 }],
  ]
  const nth = nthOf(first, calendar)
  rules.push(['monthlyNth', { calendar, freq: 'monthly', interval: 1, monthMode: 'nth', nth }])
  // Late in the month, "the 4th Thursday" is often meant as "the last Thursday".
  if (nth !== -1) {
    const { d, m, y } = dateIn(first, calendar)
    if (d + 7 > monthLength(y, m, calendar))
      rules.push(['monthlyLast', { calendar, freq: 'monthly', interval: 1, monthMode: 'nth', nth: -1 }])
  }
  rules.push(['yearly', { calendar, freq: 'yearly', interval: 1 }])
  return rules.map(([key, rule]) => ({ key, label: describeRecurrence(rule, anchor, locale, t), rule }))
}

/** Rebases a rule onto a moved anchor: explicit weekdays that only echoed the old anchor follow it. */
export const ruleForAnchor = (rule: Recurrence, oldAnchor: Date | string, newAnchor: Date | string) => {
  if (rule.freq !== 'weekly' || rule.byWeekday?.length !== 1) return rule
  if (rule.byWeekday[0] !== weekdayOf(tehranDay(new Date(oldAnchor)))) return rule
  return { ...rule, byWeekday: undefined }
}
