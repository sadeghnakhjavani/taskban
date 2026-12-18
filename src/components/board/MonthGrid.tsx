'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import React, { useMemo } from 'react'

import { EN_DAYS, FA_DAYS, monthDays, monthTitle, sameDay, startOfDay, ymd } from '@/components/board/DuePicker'
import { localizeDigits } from '@/lib/i18n/digits'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export type MonthRef = { m: number; y: number }

/** Adds months to a shown month (in the viewer's calendar). */
export const stepMonth = (v: MonthRef, delta: number): MonthRef => {
  const index = v.y * 12 + (v.m - 1) + delta
  return { m: (index % 12) + 1, y: Math.floor(index / 12) }
}

/**
 * One month of day buttons (Jalali in Persian, Gregorian in English) with month arrows. The shown
 * month is controlled so a "Today" button outside can jump to it.
 */
export const MonthGrid: React.FC<{
  month: MonthRef
  onMonth: (month: MonthRef) => void // eslint-disable-line no-unused-vars
  onPick: (day: Date) => void // eslint-disable-line no-unused-vars
  value: Date | null
}> = ({ month, onMonth, onPick, value }) => {
  const { dir, locale, t } = useI18n()
  const { days, lead } = useMemo(() => monthDays(month.y, month.m, locale), [month.y, month.m, locale])
  const today = startOfDay(new Date())
  // The previous-month arrow sits at the reading start (right in Persian).
  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight

  return (
    <div>
      <div className="mb-2 flex items-center justify-between rounded-xl bg-muted/50 p-1">
        <button
          aria-label={t('card.due.prevMonth')}
          className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-background"
          onClick={() => onMonth(stepMonth(month, -1))}
          type="button"
        >
          <Prev aria-hidden className="size-4" />
        </button>
        <span className="text-sm font-medium">{monthTitle(month.y, month.m, locale)}</span>
        <button
          aria-label={t('card.due.nextMonth')}
          className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-background"
          onClick={() => onMonth(stepMonth(month, 1))}
          type="button"
        >
          <Next aria-hidden className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {(locale === 'fa' ? FA_DAYS : EN_DAYS).map((d, i) => (
          <span
            key={d}
            className={cn(
              'py-1 text-[0.7rem] font-semibold text-muted-foreground',
              // Friday (Persian) is the weekend.
              locale === 'fa' && i === 6 && 'text-destructive-foreground/80',
            )}
          >
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {days.map((day) => {
          const selected = value && sameDay(value, day)
          const isToday = sameDay(today, day)
          const past = day < today
          return (
            <button
              key={day.getTime()}
              className={cn(
                'relative grid h-9 cursor-pointer place-items-center rounded-xl text-sm tabular-nums transition-colors',
                selected
                  ? 'bg-primary font-medium text-primary-foreground shadow-sm'
                  : cn(
                      'hover:bg-primary/10 hover:text-primary',
                      past && 'text-muted-foreground/50',
                      isToday && 'font-semibold text-primary',
                    ),
                !selected && locale === 'fa' && day.getDay() === 5 && !past && 'text-destructive-foreground/90',
              )}
              onClick={() => onPick(day)}
              type="button"
            >
              {localizeDigits(String(ymd(day, locale).d), locale)}
              {isToday && !selected && (
                <span aria-hidden className="absolute bottom-1 size-1 rounded-full bg-primary" />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
