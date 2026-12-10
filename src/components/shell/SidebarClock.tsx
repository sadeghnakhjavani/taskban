'use client'

import React, { useEffect, useState } from 'react'

import { useI18n } from '@/providers/I18n'

/**
 * Today's date and the live time (Tehran), in the sidebar footer. It renders only once mounted, so
 * the server HTML never disagrees with the browser, and ticks every second for the live seconds.
 */
export const SidebarClock: React.FC = () => {
  const { locale } = useI18n()
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    setNow(new Date())
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // fa-IR already gives the Persian calendar and digits.
  const tag = locale === 'fa' ? 'fa-IR' : 'en-US'
  const zone = { timeZone: 'Asia/Tehran' } as const

  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-1">
      {now && (
        <>
          <span className="tb-page min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold text-sidebar-accent-foreground">
              {new Intl.DateTimeFormat(tag, { weekday: 'long', ...zone }).format(now)}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', year: 'numeric', ...zone }).format(now)}
            </span>
          </span>
          <time
            className="tb-page flex shrink-0 items-center gap-2 rounded-xl bg-sidebar-accent/70 px-2.5 py-1.5 text-sm font-bold text-sidebar-accent-foreground tabular-nums"
            dateTime={now.toISOString()}
            dir="ltr"
          >
            <span aria-hidden className="tb-online size-2 rounded-full bg-emerald-500" />
            {new Intl.DateTimeFormat(tag, {
              hour: '2-digit',
              hour12: false,
              minute: '2-digit',
              second: '2-digit',
              ...zone,
            }).format(now)}
          </time>
        </>
      )}
    </div>
  )
}
