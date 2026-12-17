'use client'

import { Check, ChevronDown } from 'lucide-react'
import React, { useState } from 'react'

import { cn } from '@/utilities/cn'

export type PickerOption = { color?: null | string; key: string; name: string }

const FALLBACK = 'var(--primary)'

/**
 * A group of calendars, as in Google Calendar's side list: a collapsible heading (closed at first), then one
 * checkbox row per calendar in its own colour. Long names wrap.
 */
export const CalendarPicker: React.FC<{
  action?: React.ReactNode
  icon?: React.ReactNode
  isOn: (key: string) => boolean
  onSet: (keys: string[], on: boolean) => void
  options: PickerOption[]
  title: string
}> = ({ action, icon, isOn, onSet, options, title }) => {
  // Folded by default, so the side list stays short.
  const [open, setOpen] = useState(false)

  return (
    <section className="flex flex-col">
      <button
        aria-expanded={open}
        className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-start text-sm font-semibold hover:bg-muted"
        onClick={() => setOpen(!open)}
        type="button"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <ChevronDown
          aria-hidden
          className={cn(
            'size-4 text-muted-foreground transition-transform',
            !open && '-rotate-90 rtl:rotate-90',
          )}
        />
      </button>
      {open && (
        <div className="flex flex-col">
          {options.map((o) => {
            const on = isOn(o.key)
            const c = o.color || FALLBACK
            return (
              <button
                aria-pressed={on}
                className="flex w-full cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-start text-sm leading-snug transition-colors hover:bg-muted"
                key={o.key}
                onClick={() => onSet([o.key], !on)}
                type="button"
              >
                <span
                  className="mt-px grid size-[1.125rem] shrink-0 place-items-center rounded-[5px] border-2 transition-colors"
                  style={{ backgroundColor: on ? c : undefined, borderColor: c }}
                >
                  {on && <Check aria-hidden className={`size-3 ${o.color ? 'text-white' : 'text-primary-foreground'}`} strokeWidth={3.5} />}
                </span>
                <span className="min-w-0 flex-1 break-words" dir="auto">
                  {o.name}
                </span>
              </button>
            )
          })}
          {action}
        </div>
      )}
    </section>
  )
}
