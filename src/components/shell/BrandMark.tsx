import { cn } from '@/utilities/cn'
import React from 'react'

/** TaskBan mark: three kanban columns of different heights in an indigo tile. */
export const BrandMark: React.FC<{ className?: string }> = ({ className }) => (
  <span
    aria-hidden
    className={cn(
      'relative inline-grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-700 shadow-md shadow-indigo-600/30 ring-1 ring-white/15 ring-inset',
      className,
    )}
  >
    <svg className="size-[58%]" fill="none" viewBox="0 0 24 24">
      <rect fill="white" height="14" rx="2" width="5" x="2.5" y="4" />
      <rect fill="white" fillOpacity=".75" height="10" rx="2" width="5" x="9.5" y="4" />
      <rect fill="white" fillOpacity=".5" height="16" rx="2" width="5" x="16.5" y="4" />
    </svg>
    <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
  </span>
)
