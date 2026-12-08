// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { timeAgo } from '@/lib/i18n/relative'

const now = Date.parse('2026-12-08T12:00:00Z')
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString()

describe('timeAgo', () => {
  it('uses the largest whole unit: m, h, d, w, mo, y', () => {
    expect(timeAgo(ago(10), 'en', now)).toBe('1m')
    expect(timeAgo(ago(45 * 60), 'en', now)).toBe('45m')
    expect(timeAgo(ago(3600), 'en', now)).toBe('1h')
    expect(timeAgo(ago(23 * 3600), 'en', now)).toBe('23h')
    expect(timeAgo(ago(86400), 'en', now)).toBe('1d')
    expect(timeAgo(ago(7 * 86400), 'en', now)).toBe('1w')
    expect(timeAgo(ago(40 * 86400), 'en', now)).toBe('1mo')
    expect(timeAgo(ago(400 * 86400), 'en', now)).toBe('1y')
  })

  it('Persian digits and unit words', () => {
    expect(timeAgo(ago(3 * 86400), 'fa', now)).toBe('۳ روز')
    expect(timeAgo(ago(2 * 3600), 'fa', now)).toBe('۲ ساعت')
  })
})
