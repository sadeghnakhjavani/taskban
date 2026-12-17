import React from 'react'

import { cn } from '@/utilities/cn'

export type ActivityDay = { count: number; future: boolean; key: number; title: string; today: boolean }
/** Seven days from the first day of the week; `month` names the month that starts in it. */
export type ActivityWeek = { days: ActivityDay[]; month: null | string }

const LEVELS = ['bg-muted', 'bg-primary/25', 'bg-primary/50', 'bg-primary/75', 'bg-primary']

/**
 * My finished tasks as a map, a column per week and a square per day: the more done, the stronger.
 * The older half shows only where the card is wide enough (the caller puts it in a `@container`).
 */
export const ActivityMap: React.FC<{
  label: string
  less: string
  more: string
  /** The seven weekday names, first day of the week first. */
  weekdays: string[]
  weeks: ActivityWeek[]
}> = ({ label, less, more, weekdays, weeks }) => {
  const peak = Math.max(4, ...weeks.flatMap((week) => week.days.map((day) => day.count)))
  const level = (count: number) => Math.ceil((count / peak) * 4)

  return (
    <div className="my-auto">
      <div aria-label={label} className="flex gap-[3px]" role="img">
        <div className="flex w-5 shrink-0 flex-col text-xs leading-none text-muted-foreground">
          <span className="h-5" />
          <span className="grid flex-1 grid-rows-7 gap-[3px]">
            {weekdays.map((name, i) => (
              <span className="flex items-center" key={i}>
                {i % 2 === 0 && name}
              </span>
            ))}
          </span>
        </div>
        {weeks.map((week, w) => (
          <div
            className={cn('min-w-0 flex-1 flex-col gap-[3px]', w < weeks.length / 2 ? 'hidden @lg:flex' : 'flex')}
            key={week.days[0]!.key}
          >
            <span className="-mb-[3px] h-5 text-xs leading-4 whitespace-nowrap text-muted-foreground">
              {/* No room for a name over the last columns. */}
              {w < weeks.length - 2 && week.month}
            </span>
            {week.days.map((day) => (
              <span
                className={cn(
                  'aspect-square rounded-[4px]',
                  day.future ? 'invisible' : LEVELS[level(day.count)],
                  day.today && 'ring-1 ring-foreground/50',
                )}
                key={day.key}
                title={day.title}
              />
            ))}
          </div>
        ))}
      </div>
      <p aria-hidden className="mt-4 flex items-center justify-end gap-[3px] text-xs text-muted-foreground">
        <span className="me-1">{less}</span>
        {LEVELS.map((color) => (
          <span className={cn('size-3 rounded-[3px]', color)} key={color} />
        ))}
        <span className="ms-1">{more}</span>
      </p>
    </div>
  )
}
