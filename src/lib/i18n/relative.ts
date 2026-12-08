import { type Locale, formatNumber } from './messages'

const UNITS: [limitSeconds: number, seconds: number, en: string, fa: string][] = [
  [3600, 60, 'm', 'دقیقه'],
  [86400, 3600, 'h', 'ساعت'],
  [7 * 86400, 86400, 'd', 'روز'],
  [30 * 86400, 7 * 86400, 'w', 'هفته'],
  [365 * 86400, 30 * 86400, 'mo', 'ماه'],
  [Infinity, 365 * 86400, 'y', 'سال'],
]

/** Compact "time ago": 5m, 1h, 3d, 1w, 2mo, 1y (fa: ۳ روز). Under a minute counts as 1m. */
export const timeAgo = (iso: string, locale: Locale, now = Date.now()) => {
  const seconds = Math.max(60, (now - new Date(iso).getTime()) / 1000)
  const [, unit, en, fa] = UNITS.find(([limit]) => seconds < limit)!
  const n = Math.max(1, Math.floor(seconds / unit))
  return locale === 'fa' ? `${formatNumber(n, locale)} ${fa}` : `${n}${en}`
}
