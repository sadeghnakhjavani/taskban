'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import React, { useEffect, useMemo, useRef, useState } from 'react'

import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { localizeDigits } from '@/lib/i18n/digits'
import type { Locale } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import {
  EN_DAYS,
  FA_DAYS,
  FA_MONTHS,
  monthDays,
  monthTitle,
  sameDay,
  startOfDay,
  ymd,
} from './DuePicker'

export type DueRange = { from: Date; to: Date }

/** "۱ آذر" / "Dec 1" — with the year only when it is not this year. */
export const shortDay = (date: Date, locale: Locale) => {
  const { d, m, y } = ymd(date, locale)
  const year = y !== ymd(new Date(), locale).y ? ` ${localizeDigits(String(y), locale)}` : ''
  if (locale === 'fa') return `${localizeDigits(String(d), locale)} ${FA_MONTHS[m - 1]}${year}`
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)
  return `${month} ${d}${year}`
}

export const rangeLabel = (range: DueRange, locale: Locale) =>
  sameDay(range.from, range.to)
    ? shortDay(range.from, locale)
    : `${shortDay(range.from, locale)} – ${shortDay(range.to, locale)}`

const footButton = 'min-h-10 cursor-pointer rounded-xl px-4 text-sm font-semibold transition-colors'

/**
 * A month calendar (Jalali in Persian, Gregorian in English) to pick a due date range, opened
 * under `children` (the due filter): the first tap sets the start, the second the end; "Apply"
 * filters by it.
 */
export const DueRangePicker: React.FC<{
  children: React.ReactNode
  onChange: (range: DueRange | null) => void // eslint-disable-line no-unused-vars
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  value: DueRange | null
}> = ({ children, onChange, onOpenChange: setOpen, open, value }) => {
  const { dir, locale, t } = useI18n()
  const anchor = useRef<HTMLDivElement>(null)
  const [from, setFrom] = useState<Date | null>(null)
  const [to, setTo] = useState<Date | null>(null)
  const [hover, setHover] = useState<Date | null>(null)
  const [month, setMonth] = useState(() => ymd(new Date(), locale))

  useEffect(() => {
    if (!open) return
    setFrom(value?.from ?? null)
    setTo(value?.to ?? null)
    setHover(null)
    setMonth(ymd(value?.from ?? new Date(), locale))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const { days, lead } = useMemo(
    () => monthDays(month.y, month.m, locale),
    [month.y, month.m, locale],
  )
  const step = (delta: number) =>
    setMonth((v) => {
      const m = v.m + delta
      return m < 1 ? { ...v, m: 12, y: v.y - 1 } : m > 12 ? { ...v, m: 1, y: v.y + 1 } : { ...v, m }
    })
  const today = startOfDay(new Date())
  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight

  /** First tap: start. Second: end (the two swap if the end comes first). Third: start again. */
  const pick = (day: Date) => {
    if (!from || to) {
      setFrom(day)
      setTo(null)
    } else if (day < from) {
      setTo(from)
      setFrom(day)
    } else setTo(day)
  }

  // While only the start is chosen, the hovered day previews the end.
  const end = to ?? (from && hover && hover >= from ? hover : null)
  const inRange = (day: Date) => Boolean(from && end && day > from && day < end)

  const apply = () => {
    if (!from) return
    onChange({ from, to: to ?? from })
    setOpen(false)
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverAnchor asChild>
        <div ref={anchor} className="min-w-0">
          {children}
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        className="w-[22rem] max-w-[calc(100vw-2rem)] p-0"
        dir={dir}
        // The filter's own dropdown hands focus back to its button as it closes, just as this
        // opens: neither that nor a click on the filter itself should close the calendar.
        onFocusOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (anchor.current?.contains(e.target as Node)) e.preventDefault()
        }}
      >
        <header className="flex flex-col gap-0.5 border-b px-4 py-3">
          <h3 className="text-sm font-bold">{t('ptasks.due.range')}</h3>
          <p className="text-xs text-muted-foreground">
            {from ? rangeLabel({ from, to: to ?? from }, locale) : t('ptasks.due.rangeHint')}
          </p>
        </header>

        <div className="p-3">
          <div className="mb-2 flex items-center justify-between rounded-xl bg-muted/50 p-1">
            <button
              aria-label={t('card.due.prevMonth')}
              className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-background"
              onClick={() => step(-1)}
              type="button"
            >
              <Prev aria-hidden className="size-4" />
            </button>
            <span className="text-sm font-bold">{monthTitle(month.y, month.m, locale)}</span>
            <button
              aria-label={t('card.due.nextMonth')}
              className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-background"
              onClick={() => step(1)}
              type="button"
            >
              <Next aria-hidden className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center" onMouseLeave={() => setHover(null)}>
            {(locale === 'fa' ? FA_DAYS : EN_DAYS).map((d, i) => (
              <span
                key={d}
                className={cn(
                  'py-1 text-[0.7rem] font-semibold text-muted-foreground',
                  locale === 'fa' && i === 6 && 'text-rose-500/80',
                )}
              >
                {d}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`b${i}`} />
            ))}
            {days.map((day) => {
              const isEdge = (from && sameDay(from, day)) || (end && sameDay(end, day))
              const between = inRange(day)
              const isToday = sameDay(today, day)
              return (
                <button
                  key={day.getTime()}
                  aria-pressed={Boolean(isEdge || between)}
                  className={cn(
                    'relative grid h-9 cursor-pointer place-items-center text-sm tabular-nums transition-colors',
                    isEdge
                      ? 'rounded-xl bg-primary font-bold text-primary-foreground shadow-md shadow-primary/25'
                      : between
                        ? 'bg-primary/10 text-primary'
                        : cn(
                            'rounded-xl hover:bg-primary/10 hover:text-primary',
                            isToday && 'font-bold text-primary',
                          ),
                  )}
                  onClick={() => pick(day)}
                  onMouseEnter={() => setHover(day)}
                  type="button"
                >
                  {localizeDigits(String(ymd(day, locale).d), locale)}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t px-3 py-2.5">
          {value ? (
            <button
              className={cn(
                footButton,
                'px-3 text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
              )}
              onClick={() => {
                onChange(null)
                setOpen(false)
              }}
              type="button"
            >
              {t('ptasks.due.rangeClear')}
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              className={cn(footButton, 'hover:bg-muted')}
              onClick={() => setOpen(false)}
              type="button"
            >
              {t('common.cancel')}
            </button>
            <button
              className={cn(
                footButton,
                'bg-primary text-primary-foreground hover:bg-primary/90 disabled:cursor-default disabled:opacity-40',
              )}
              disabled={!from}
              onClick={apply}
              type="button"
            >
              {t('ptasks.due.rangeApply')}
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
