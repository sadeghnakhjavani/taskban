/** Pure helpers of the project calendar. Days are the viewer's local days. */
import { jalaaliMonthLength, toJalaali } from 'jalaali-js'

import { monthDays, ymd } from '@/components/board/DuePicker'
import type { Locale } from '@/lib/i18n/messages'

export type MonthDay = { d: number; m: number }
/** A member's birthday as month and day only (the year never reaches the browser). */
export type Birthday = { en: MonthDay; fa: MonthDay; id: number; name: string }

export const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`

export const shiftDays = (date: Date, n: number) => {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

/** Whole weeks covering the month, with the neighbouring months' days at both ends. */
export const monthGrid = (y: number, m: number, locale: Locale): Date[] => {
  const { days, lead } = monthDays(y, m, locale)
  const first = shiftDays(days[0]!, -lead)
  const count = Math.ceil((lead + days.length) / 7) * 7
  return Array.from({ length: count }, (_, i) => shiftDays(first, i))
}

/** Every day an event covers (just its start day without a later end), at most 62. */
export const eventDays = (start: string, end?: null | string): Date[] => {
  const first = new Date(start)
  first.setHours(0, 0, 0, 0)
  const last = end ? new Date(end) : first
  const days = [first]
  for (let d = shiftDays(first, 1); d <= last && days.length < 62; d = shiftDays(d, 1)) days.push(d)
  return days
}

/** A stored birth date as its Jalali and Gregorian month/day (Tehran day). */
export const birthdayOf = (iso: string): { en: MonthDay; fa: MonthDay } => {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' })
    .format(new Date(iso))
    .split('-')
    .map(Number) as [number, number, number]
  const j = toJalaali(y, m, d)
  return { en: { d, m }, fa: { d: j.jd, m: j.jm } }
}

/** True on the birthday; a day the year lacks (30 Esfand, 29 Feb) falls on the month's last day. */
export const isBirthday = (date: Date, birthday: Birthday, locale: Locale) => {
  const { d, m, y } = ymd(date, locale)
  const born = locale === 'fa' ? birthday.fa : birthday.en
  const length = locale === 'fa' ? jalaaliMonthLength(y, m) : new Date(y, m, 0).getDate()
  return born.m === m && Math.min(born.d, length) === d
}

/** The due date after dropping a card on `day`: its time of day stays (08:00 without one). */
export const dueOn = (day: Date, due: null | string) => {
  const d = new Date(day)
  const old = due ? new Date(due) : null
  d.setHours(old?.getHours() ?? 8, old?.getMinutes() ?? 0, 0, 0)
  return d.toISOString()
}
