'use client'

import * as React from 'react'

import { Input } from '@/components/ui/input'
import { localizeDigits, toAsciiDigits } from '@/lib/i18n/digits'
import { useI18n } from '@/providers/I18n'

/**
 * A whole number between `min` and `max`, shown in the digits of the language. A text box, because
 * `type="number"` can only hold Latin digits; arrow keys still step the value.
 */
function NumberInput({
  max,
  min,
  onValueChange,
  value,
  ...props
}: Omit<React.ComponentProps<'input'>, 'max' | 'min' | 'onChange' | 'type' | 'value'> & {
  max: number
  min: number
  onValueChange: (value: number) => void // eslint-disable-line no-unused-vars
  value: number
}) {
  const { locale } = useI18n()
  const commit = (next: number) => onValueChange(Math.max(min, Math.min(max, next)))

  return (
    <Input
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={value}
      dir="ltr"
      inputMode="numeric"
      onChange={(e) => commit(Number(toAsciiDigits(e.target.value).replace(/\D/g, '')) || min)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        commit(value + (e.key === 'ArrowUp' ? 1 : -1))
      }}
      role="spinbutton"
      type="text"
      value={localizeDigits(String(value), locale)}
      {...props}
    />
  )
}

export { NumberInput }
