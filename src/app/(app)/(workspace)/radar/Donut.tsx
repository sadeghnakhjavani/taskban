import Link from 'next/link'
import React from 'react'

/** Categorical slots in fixed order (light/dark); everything past them folds into «other». */
export const SLICE_COLORS = [
  'var(--foreground)',
  'color-mix(in oklab, var(--foreground) 74%, var(--card))',
  'color-mix(in oklab, var(--foreground) 56%, var(--card))',
  'color-mix(in oklab, var(--foreground) 40%, var(--card))',
  'color-mix(in oklab, var(--foreground) 26%, var(--card))',
]
export const OTHER_COLOR = 'color-mix(in oklab, var(--foreground) 14%, var(--card))'

export type Slice = { color: string; count: number; href?: string; label: string; percent: string; shown: string }

/** Work by project: a ring with the total inside, and every slice written out beside it. */
export const Donut: React.FC<{ slices: Slice[]; total: string; unit: string }> = ({ slices, total, unit }) => {
  const sum = slices.reduce((all, s) => all + s.count, 0)
  const gap = slices.length > 1 ? 0.8 : 0
  let offset = 0
  return (
    <div className="@container my-auto">
      <div className="flex flex-col items-center gap-6 @md:flex-row">
      <div className="relative size-44 shrink-0">
        <svg aria-hidden className="size-full -rotate-90" viewBox="0 0 42 42">
          {slices.map((s) => {
            const length = (s.count / sum) * 100
            const start = offset
            offset += length
            return (
              <circle
                cx="21"
                cy="21"
                className="tb-draw"
                fill="none"
                data-tip={`${s.label}: ${s.shown} (${s.percent})`}
                key={s.label}
                r="15.915"
                strokeDasharray={`${Math.max(0.2, length - gap)} ${100 - Math.max(0.2, length - gap)}`}
                strokeDashoffset={-start}
                strokeWidth="6"
                style={{ stroke: s.color }}
              />
            )
          })}
        </svg>
        <p className="absolute inset-0 grid place-content-center text-center">
          <span className="block text-3xl font-semibold">{total}</span>
          <span className="block text-xs text-muted-foreground">{unit}</span>
        </p>
      </div>
      <ul className="flex w-full min-w-0 flex-col gap-2 text-sm">
        {slices.map((s) => {
          const row = (
            <>
              <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
              <span className="min-w-0 flex-1 truncate">{s.label}</span>
              <span className="font-semibold tabular-nums">{s.shown}</span>
              <span className="w-11 text-end text-xs text-muted-foreground tabular-nums">{s.percent}</span>
            </>
          )
          return (
            <li key={s.label}>
              {s.href ? (
                <Link className="-mx-1.5 flex items-center gap-2 rounded-lg px-1.5 py-0.5 hover:bg-accent" href={s.href}>
                  {row}
                </Link>
              ) : (
                <span className="flex items-center gap-2 py-0.5">{row}</span>
              )}
            </li>
          )
        })}
      </ul>
      </div>
    </div>
  )
}
