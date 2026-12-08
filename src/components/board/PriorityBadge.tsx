import { Flag } from 'lucide-react'
import React from 'react'

import { cn } from '@/utilities/cn'

import { type Priority, PRIORITY_CHIP, PRIORITY_FLAG } from './priority'

/**
 * A card's priority as a small tinted badge with a flag (board cards, task lists). Labels come in
 * already translated, so it works in server and client components alike.
 */
export const PriorityBadge: React.FC<{
  className?: string
  label: string
  priority: Priority
  title: string
}> = ({ className, label, priority, title }) => (
  <span
    className={cn(
      'flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold',
      PRIORITY_CHIP[priority],
      className,
    )}
    title={title}
  >
    <Flag aria-hidden className="size-3.5" />
    <span className="sr-only">{title}: </span>
    {label}
  </span>
)

/** A card's priority as a coloured flag alone, its name on hover and for screen readers. */
export const PriorityFlag: React.FC<{ className?: string; label: string; priority: Priority }> = ({
  className,
  label,
  priority,
}) => (
  <span className={cn('grid h-6 shrink-0 place-items-center', className)} title={label}>
    <Flag aria-hidden className={cn('size-3.5', PRIORITY_FLAG[priority])} />
    <span className="sr-only">{label}</span>
  </span>
)
