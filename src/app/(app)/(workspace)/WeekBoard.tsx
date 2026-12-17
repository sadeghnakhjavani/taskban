import React from 'react'

import { cn } from '@/utilities/cn'

export type WeekDay = {
  count: number
  /** Still to come: a fainter column without a count. */
  future: boolean
  key: number
  /** The count in the panel's digits. */
  label: string
  long: string
  narrow: string
  title: string
  today: boolean
}

/** Least inside height of a column, in px (it grows with its card), and the gap between its cards. */
const COLUMN = 144
const GAP = 4
const MAX_CARD = 20
/** Beyond this many cards a column could not show them apart, so one card stands for several tasks. */
const MAX_CARDS = 20

/**
 * This week as a small kanban board: a column per day and a card per finished task,
 * stacked from the bottom. An empty day is an empty column; today is the accent.
 */
export const WeekBoard: React.FC<{ days: WeekDay[] }> = ({ days }) => {
  const peak = Math.max(1, ...days.map((d) => d.count))
  const perCard = Math.ceil(peak / MAX_CARDS)
  const tallest = Math.ceil(peak / perCard)
  const height = Math.min(MAX_CARD, Math.floor((COLUMN - GAP * (tallest - 1)) / tallest))

  return (
    <ol className="grid flex-1 grid-cols-7 gap-1.5 sm:gap-2">
      {days.map((day) => (
        <li className="flex min-w-0 flex-col text-center" key={day.key} title={day.title}>
          <div
            aria-hidden
            className={cn('flex flex-1 flex-col justify-end rounded-[10px] p-1.5', day.future ? 'bg-muted/40' : 'bg-muted')}
            style={{ gap: GAP, minHeight: COLUMN + 12 }}
          >
            {Array.from({ length: Math.ceil(day.count / perCard) }, (_, i) => (
              <span
                className={cn('w-full shrink-0 rounded-[4px]', day.today ? 'bg-primary' : 'bg-foreground/30')}
                key={i}
                style={{ height }}
              />
            ))}
          </div>
          <p className={cn('mt-2 truncate text-xs leading-5', day.today ? 'font-medium text-primary' : 'text-muted-foreground')}>
            <span aria-hidden className="@md:hidden">
              {day.narrow}
            </span>
            <span className="@max-md:sr-only">{day.long}</span>
          </p>
          <p className={cn('text-xs leading-5 tabular-nums', day.count ? 'text-foreground' : 'text-muted-foreground')}>
            {day.future ? '\u00a0' : day.label}
          </p>
        </li>
      ))}
    </ol>
  )
}
