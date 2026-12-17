import { BellRing, SquareCheckBig, Users } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { cn } from '@/utilities/cn'

const ICONS = { meeting: Users, reminder: BellRing, task: SquareCheckBig }

export type UpcomingItem = {
  at: number
  href: string
  key: string
  kind: keyof typeof ICONS
  /** The project of a task, or what the item is. */
  sub: string
  /** Empty for an all-day reminder. */
  time: string
  title: string
}

/** A row's piece of the timeline: the pieces touch, so the line runs unbroken from first to last. */
const Rail: React.FC<{ children: React.ReactNode; first?: boolean; last?: boolean }> = ({ children, first, last }) => (
  <span aria-hidden className="relative grid w-7 shrink-0 place-items-center self-stretch">
    <span className={cn('absolute inset-x-0 mx-auto w-px bg-foreground/20', first ? 'top-1/2' : 'top-0', last ? 'bottom-1/2' : 'bottom-0')} />
    {children}
  </span>
)

/** What waits for me in the coming days as a timeline, a heading per day: due tasks, meetings and reminders. */
export const UpcomingList: React.FC<{ days: { items: UpcomingItem[]; label: string }[] }> = ({ days }) => (
  <ul className="-mx-2 flex max-h-80 flex-col overflow-y-auto">
    {days.map((day, d) => (
      <li key={day.label}>
        <h3 className="flex h-8 items-center gap-3 px-2 text-xs text-muted-foreground">
          <Rail first={d === 0}>
            <span className="relative size-2 rounded-full bg-muted-foreground" />
          </Rail>
          {day.label}
        </h3>
        <ul>
          {day.items.map(({ href, key, kind, sub, time, title }, i) => {
            const Icon = ICONS[kind]
            return (
              <li key={key}>
                <Link
                  className="flex items-center gap-3 rounded-[10px] px-2 transition-colors hover:bg-muted"
                  href={href}
                >
                  <Rail last={d === days.length - 1 && i === day.items.length - 1}>
                    <span className="relative grid size-7 place-items-center rounded-full border border-foreground/20 bg-card">
                      <Icon className="size-3.5 text-muted-foreground" strokeWidth={1.5} />
                    </span>
                  </Rail>
                  <span className="min-w-0 flex-1 py-1.5">
                    <span
                      className="block truncate text-sm leading-6 [[dir=ltr]_&]:text-left [[dir=rtl]_&]:text-right"
                      dir="auto"
                    >
                      {title}
                    </span>
                    <span
                      className="block truncate text-xs leading-5 text-muted-foreground [[dir=ltr]_&]:text-left [[dir=rtl]_&]:text-right"
                      dir="auto"
                    >
                      {sub}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums">{time}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </li>
    ))}
  </ul>
)
