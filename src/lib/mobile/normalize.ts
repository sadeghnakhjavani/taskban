/**
 * Iranian mobile numbers (spec §27). Accepts the forms people actually type — `9121234567`,
 * `09121234567`, `+98 912 123 4567`, `0098…`, `98…`, Persian/Arabic digits, spaces, dashes,
 * parentheses — and returns the canonical `+989XXXXXXXXX`, or `null` when invalid.
 */
const toAsciiDigits = (value: string) =>
  value
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))

const NATIONAL_PATTERN = /^9\d{9}$/

export const normalizeIranMobile = (input: unknown): string | null => {
  if (typeof input !== 'string' && typeof input !== 'number') return null
  let digits = toAsciiDigits(String(input)).replace(/[\s\-().‌‎‏]/g, '')

  if (digits.startsWith('+')) digits = digits.slice(1)
  if (!/^\d+$/.test(digits)) return null

  if (digits.startsWith('0098')) digits = digits.slice(4)
  else if (digits.startsWith('98') && digits.length === 12) digits = digits.slice(2)
  else if (digits.startsWith('0')) digits = digits.slice(1)

  return NATIONAL_PATTERN.test(digits) ? `+98${digits}` : null
}

export const isValidIranMobile = (input: unknown) => normalizeIranMobile(input) !== null

/** `+989121234567` → `09121234567` (the local format SMS gateways expect). */
export const toLocalMobile = (canonical: string) => `0${canonical.replace(/^\+98/, '')}`

/** Masks the middle digits for logs and UI: `+98912***4567`. */
export const maskMobile = (canonical: string) =>
  canonical.replace(/^(\+98\d{3})\d{3}(\d{4})$/, '$1***$2')
