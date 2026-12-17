import { cn } from '@/utilities/cn'
import React from 'react'

/** TaskBan mark: three kanban columns of different heights on a flat black (white in dark) tile. */
export const BrandMark: React.FC<{ className?: string }> = ({ className }) => (
  <span
    aria-hidden
    className={cn(
      'inline-grid size-9 shrink-0 place-items-center rounded-[10px] bg-primary text-primary-foreground',
      className,
    )}
  >
    <svg className="size-[58%]" fill="none" viewBox="0 0 24 24">
      <rect fill="currentColor" height="14" rx="2" width="5" x="2.5" y="4" />
      <rect fill="currentColor" fillOpacity=".75" height="10" rx="2" width="5" x="9.5" y="4" />
      <rect fill="currentColor" fillOpacity=".5" height="16" rx="2" width="5" x="16.5" y="4" />
    </svg>
  </span>
)
