'use client'

import React, { useState } from 'react'

export type Column = { created: number; done: number; label: string; title: string }

type Series = 'created' | 'done'

/** Created and finished tasks side by side per day, week or month; oldest first in reading order. */
export const Throughput: React.FC<{
  columns: Column[]
  labels: { created: string; done: string; table: string }
  locale: string
  separator: string
  series?: Series[]
}> = ({ columns, labels, locale, separator, series = ['created', 'done'] }) => {
  const [active, setActive] = useState<null | number>(null)
  const n = (value: number) => value.toLocaleString(locale)
  const peak = Math.max(4, ...columns.flatMap((c) => series.map((key) => c[key])))
  // A round top for the scale, so the middle line is a whole number too.
  const unit = 10 ** Math.floor(Math.log10(peak))
  const top = Math.ceil(peak / unit) * unit
  const max = top % 2 ? top + 1 : top
  const every = Math.ceil(columns.length / 7)
  const shown = active === null ? null : columns[active]

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex gap-4">
          {series.map((key) => (
            <span className="flex items-center gap-1.5" key={key}>
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: `var(--series-${key})` }} />
              {labels[key]}
            </span>
          ))}
        </div>
        <p aria-live="polite" className="min-h-4 font-medium text-foreground tabular-nums">
          {shown && `${shown.title} — ${series.map((key) => `${labels[key]}: ${n(shown[key])}`).join(' · ')}`}
        </p>
      </div>
      <div className="flex gap-2">
        <div aria-hidden className="flex h-48 flex-col justify-between text-[0.65rem] text-muted-foreground tabular-nums">
          <span className="-translate-y-1/2">{n(max)}</span>
          <span>{n(max / 2)}</span>
          <span className="translate-y-1/2">{n(0)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-48">
            {[0, 50, 100].map((at) => (
              <span aria-hidden className="absolute inset-x-0 border-t border-border/60" key={at} style={{ top: `${at}%` }} />
            ))}
            <div className="relative flex h-full items-end">
              {columns.map((c, i) => (
                <button
                  aria-label={`${c.title}: ${series.map((key) => `${labels[key]} ${n(c[key])}`).join(separator)}`}
                  className="flex h-full min-w-0 flex-1 cursor-default items-end justify-center gap-[2px] rounded-md px-px hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                  key={c.title}
                  onBlur={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                  type="button"
                >
                  {series.map((key) => (
                    <span
                      className="tb-grow-y w-1/2 max-w-4 rounded-t-[4px]"
                      key={key}
                      style={{ background: `var(--series-${key})`, height: `${(c[key] / max) * 100}%` }}
                    />
                  ))}
                </button>
              ))}
            </div>
          </div>
          <div aria-hidden className="mt-2 flex text-[0.65rem] text-muted-foreground">
            {columns.map((c, i) => (
              <span className="min-w-0 flex-1 text-center whitespace-nowrap" key={c.title}>
                {(columns.length - 1 - i) % every === 0 ? c.label : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
      <table className="sr-only">
        <caption>{labels.table}</caption>
        <thead>
          <tr>
            <th />
            {series.map((key) => (
              <th key={key}>{labels[key]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((c) => (
            <tr key={c.title}>
              <th>{c.title}</th>
              {series.map((key) => (
                <td key={key}>{n(c[key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
