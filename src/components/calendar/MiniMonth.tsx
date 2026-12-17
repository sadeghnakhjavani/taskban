'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import React from 'react'

import { EN_DAYS, FA_DAYS, monthTitle, ymd } from '@/components/board/DuePicker'
import { dayKey, monthGrid } from '@/lib/calendar'
import { localizeDigits } from '@/lib/i18n/digits'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import type { MonthCtx } from './CalendarViews'

/** A small month beside the big one, like Google Calendar's: a day press jumps there. */
export const MiniMonth: React.FC<{ ctx: MonthCtx }> = ({ ctx }) => {
  const { dir, locale, t } = useI18n()
  const { month, selected, setMonth, setSelected, today } = ctx
  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight
  const step = (delta: number) => {
    const m = month.m + delta
    setMonth(
      m < 1
        ? { ...month, m: 12, y: month.y - 1 }
        : m > 12
          ? { ...month, m: 1, y: month.y + 1 }
          : { ...month, m },
    )
  }
  const btn = 'grid size-7 cursor-pointer place-items-center rounded-full hover:bg-muted'

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-1">
        <h3 className="px-1 text-sm font-semibold">{monthTitle(month.y, month.m, locale)}</h3>
        <span className="flex">
          <button
            aria-label={t('calendar.prev')}
            className={btn}
            onClick={() => step(-1)}
            type="button"
          >
            <Prev aria-hidden className="size-4" />
          </button>
          <button
            aria-label={t('calendar.next')}
            className={btn}
            onClick={() => step(1)}
            type="button"
          >
            <Next aria-hidden className="size-4" />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-7 text-center text-[0.6875rem] text-muted-foreground">
        {(locale === 'fa' ? FA_DAYS : EN_DAYS).map((name) => (
          <span className="py-1" key={name}>
            {[...name][0]}
          </span>
        ))}
        {monthGrid(month.y, month.m, locale).map((day) => {
          const { d, m } = ymd(day, locale)
          const isToday = dayKey(day) === dayKey(today)
          const isSelected = dayKey(day) === dayKey(selected)
          return (
            <button
              className={cn(
                'mx-auto grid size-7 cursor-pointer place-items-center rounded-full text-xs tabular-nums transition-colors hover:bg-muted',
                m !== month.m ? 'text-muted-foreground/50' : 'text-foreground',
                isSelected && !isToday && 'bg-primary/15 font-medium',
                isToday && 'bg-primary font-medium text-primary-foreground hover:bg-primary',
              )}
              key={dayKey(day)}
              onClick={() => {
                setSelected(day)
                setMonth(ymd(day, locale))
              }}
              type="button"
            >
              {localizeDigits(String(d), locale)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
