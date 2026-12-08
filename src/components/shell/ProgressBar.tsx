import React from 'react'

import { cn } from '@/utilities/cn'

/** Labelled progress bar (project cards, board lists). Works in server and client components. */
export const ProgressBar: React.FC<{ color: string; label: string; pct: number; value: string; thin?: boolean }> = ({
  color,
  label,
  pct,
  thin,
  value,
}) => (
  <div>
    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
      <span className="font-medium text-foreground/80">{label}</span>
      <span className="text-muted-foreground tabular-nums">{value}</span>
    </div>
    <div
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={pct}
      className={cn('overflow-hidden rounded-full bg-muted', thin ? 'h-1.5' : 'h-2')}
      role="progressbar"
    >
      <div className="h-full rounded-full transition-[width] duration-500" style={{ background: color, width: `${pct}%` }} />
    </div>
  </div>
)

export const percentOf = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0)
