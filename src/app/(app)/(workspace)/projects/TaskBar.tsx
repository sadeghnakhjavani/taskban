'use client'

import React, { useEffect, useRef, useState } from 'react'

import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** A segment and its gap. Narrower than this per task, the three parts are drawn whole. */
const MIN_STEP = 6

/** A project's tasks as one bar: done, then the current user's open ones, then the rest. */
export const TaskBar: React.FC<{
  className?: string
  done: number
  mine: number
  total: number
}> = ({ className, done, mine, total }) => {
  const { t } = useI18n()
  const ref = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const rest = Math.max(total - done - mine, 0)
  const parts = [
    { color: done === total ? 'bg-success' : 'bg-foreground', n: done },
    { color: 'bg-foreground/40', n: mine },
    { color: 'bg-foreground/10', n: rest },
  ]
  const segments =
    total * MIN_STEP <= width
      ? parts.flatMap(({ color, n }) => Array.from({ length: n }, () => ({ color, grow: 1 })))
      : parts.filter((p) => p.n > 0).map(({ color, n }) => ({ color, grow: n }))

  return (
    <span
      aria-label={t('projects.bar', { done, mine, total })}
      ref={ref}
      className={cn('flex h-2 gap-0.5 overflow-hidden rounded-sm', className)}
      role="img"
      title={t('projects.bar', { done, mine, total })}
    >
      {segments.map(({ color, grow }, i) => (
        <span className={cn('min-w-0 basis-0', color)} key={i} style={{ flexGrow: grow }} />
      ))}
    </span>
  )
}

/** The count of the current user's open tasks, marked with the bar's colour for them. */
export const MineMark: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center gap-1.5 text-foreground tabular-nums">
    <span aria-hidden className="size-2 rounded-sm bg-foreground/40" />
    {children}
  </span>
)
