const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

export type Locale = 'fa' | 'en'

/** Latin digits → Persian for display (`fa`); unchanged otherwise. */
export const localizeDigits = (text: string, locale: Locale): string =>
  locale === 'fa' ? text.replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)]!) : text

/** Persian or Arabic-Indic digits → Latin, for values that are checked or stored (codes, numbers). */
export const toAsciiDigits = (text: string): string =>
  text
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
