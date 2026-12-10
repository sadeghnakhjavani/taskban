// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { MESSAGES, translate, type Locale, type MessageKey } from '@/lib/i18n/messages'
import {
  describeRecurrence,
  nextOccurrence,
  occurrences,
  parseRecurrence,
  presetsFor,
  ruleEnd,
  tehranDay,
  tehranMinutes,
  weekdayOf,
  type Recurrence,
} from '@/lib/recurrence'

const t = (locale: Locale) => (key: MessageKey, vars?: Record<string, number | string>) =>
  translate(MESSAGES[locale], locale, key, vars)
/** A Tehran wall-clock time as an instant (UTC+3:30). */
const tehran = (iso: string) => new Date(`${iso}+03:30`)
const local = (d: Date) => new Date(d.getTime() + 3.5 * 3_600_000).toISOString().slice(0, 16)
const YEAR = 400 * 86_400_000

describe('recurrence: Tehran days', () => {
  it('cuts days and weekdays on Tehran time, whatever the machine zone', () => {
    const late = tehran('2026-12-12T23:30') // Saturday 23:30 in Tehran, Saturday 20:00 UTC
    expect(weekdayOf(tehranDay(late))).toBe(0)
    expect(tehranMinutes(late)).toBe(23 * 60 + 30)
    const early = tehran('2026-12-13T01:00') // Sunday 01:00 in Tehran, still Saturday in UTC
    expect(weekdayOf(tehranDay(early))).toBe(1)
  })
})

describe('recurrence: expansion', () => {
  it('repeats daily every n days at the anchor time', () => {
    const anchor = tehran('2026-12-10T09:15')
    const rule: Recurrence = { calendar: 'jalali', freq: 'daily', interval: 2 }
    const got = occurrences(rule, anchor, anchor, anchor.getTime() + 7 * 86_400_000)
    expect(got.map(local)).toEqual([
      '2026-12-10T09:15',
      '2026-12-12T09:15',
      '2026-12-14T09:15',
      '2026-12-16T09:15',
    ])
  })

  it('repeats weekly on several days, every other Saturday-first week', () => {
    const anchor = tehran('2026-12-12T11:00') // Saturday
    const rule: Recurrence = { byWeekday: [0, 2], calendar: 'jalali', freq: 'weekly', interval: 2 }
    const got = occurrences(rule, anchor, anchor, anchor.getTime() + 21 * 86_400_000)
    expect(got.map(local)).toEqual([
      '2026-12-12T11:00', // Sat
      '2026-12-14T11:00', // Mon
      '2026-12-26T11:00', // Sat, two weeks later
      '2026-12-28T11:00',
    ])
  })

  it('defaults a weekly rule to the anchor weekday (content council: Sundays 11:00)', () => {
    const anchor = tehran('2026-12-13T11:00') // Sunday
    const next = nextOccurrence({ calendar: 'jalali', freq: 'weekly', interval: 1 }, anchor, anchor)
    expect(local(next!)).toBe('2026-12-20T11:00')
  })

  it('clamps day 31 to the end of shorter Jalali months', () => {
    const anchor = tehran('2026-08-22T08:00') // 31 Mordad 1405
    const rule: Recurrence = { calendar: 'jalali', freq: 'monthly', interval: 1 }
    const got = occurrences(rule, anchor, anchor, anchor.getTime() + 80 * 86_400_000)
    expect(got.map(local)).toEqual([
      '2026-08-22T08:00', // 31 Mordad
      '2026-09-22T08:00', // 31 Shahrivar
      '2026-10-22T08:00', // 30 Mehr
    ])
  })

  it('falls back to 29 Esfand for a yearly 30 Esfand', () => {
    const anchor = tehran('2025-03-20T10:00') // 30 Esfand 1403 (leap)
    const got = occurrences({ calendar: 'jalali', freq: 'yearly', interval: 1 }, anchor, anchor, anchor.getTime() + 2 * YEAR)
    expect(got.map(local)).toEqual(['2025-03-20T10:00', '2026-03-20T10:00', '2027-03-20T10:00']) // 29 Esfand
  })

  it('finds the last Thursday of each Jalali month', () => {
    const anchor = tehran('2026-12-17T16:00') // Thursday 26 Azar 1405, the last Thursday of Azar
    const rule = { calendar: 'jalali', freq: 'monthly', interval: 1, monthMode: 'nth', nth: -1 } as Recurrence
    const got = occurrences(rule, anchor, anchor, anchor.getTime() + 70 * 86_400_000)
    expect(got.map(local)).toEqual(['2026-12-17T16:00', '2027-01-14T16:00', '2027-02-18T16:00'])
    for (const d of got) expect(weekdayOf(tehranDay(d))).toBe(5)
  })

  it('stops at until and after count, and skips removed occurrences', () => {
    const anchor = tehran('2026-12-12T09:00')
    const weekly: Recurrence = { calendar: 'jalali', freq: 'weekly', interval: 1 }
    const until = { ...weekly, until: tehran('2026-12-26T23:59').toISOString() }
    expect(occurrences(until, anchor, 0, Infinity)).toHaveLength(3)
    expect(local(ruleEnd(until, anchor)!)).toBe('2026-12-26T09:00')

    const count = { ...weekly, count: 4 }
    const removed = [tehran('2026-12-19T00:00').toISOString()] // the same Tehran day, any time
    const got = occurrences(count, anchor, 0, Infinity, { exceptions: removed })
    expect(got.map(local)).toEqual(['2026-12-12T09:00', '2026-12-26T09:00', '2027-01-02T09:00'])
    expect(ruleEnd({ calendar: 'jalali', freq: 'daily', interval: 1 }, anchor)).toBeNull()
  })

  it('rejects malformed rules and cleans the rest', () => {
    expect(parseRecurrence(null)).toBeNull()
    expect(parseRecurrence({ freq: 'hourly' })).toBeNull()
    expect(parseRecurrence({ byWeekday: [9, 2, 2, 0], freq: 'weekly', interval: 0 })).toEqual({
      byWeekday: [0, 2],
      calendar: 'jalali',
      freq: 'weekly',
      interval: 1,
    })
  })
})

describe('recurrence: words', () => {
  const anchor = tehran('2026-12-12T09:00') // Saturday 21 Azar 1405

  it('describes rules in Persian and English', () => {
    expect(describeRecurrence({ calendar: 'jalali', freq: 'weekly', interval: 1 }, anchor, 'fa', t('fa'))).toBe(
      'هر هفته، شنبه',
    )
    expect(
      describeRecurrence({ byWeekday: [0, 1, 2, 3, 4], calendar: 'jalali', freq: 'weekly', interval: 1 }, anchor, 'fa', t('fa')),
    ).toBe('روزهای کاری (شنبه تا چهارشنبه)')
    expect(describeRecurrence({ calendar: 'jalali', freq: 'monthly', interval: 1 }, anchor, 'fa', t('fa'))).toBe(
      'هر ماه، روز ۲۱',
    )
    expect(
      describeRecurrence({ calendar: 'gregorian', count: 5, freq: 'weekly', interval: 2 }, anchor, 'en', t('en')),
    ).toBe('Every 2 weeks on Saturday, 5 times')
  })

  it('offers presets for the chosen date, with "last" late in the month', () => {
    const keys = presetsFor(tehran('2026-12-17T09:00'), 'fa', t('fa')).map((p) => p.key)
    expect(keys).toEqual(['daily', 'workdays', 'weekly', 'monthly', 'monthlyNth', 'monthlyLast', 'yearly'])
  })
})
