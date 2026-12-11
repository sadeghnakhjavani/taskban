'use client'

import { FilterX, Search } from 'lucide-react'
import React from 'react'

import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { Input } from './input'

/** Pill classes shared by every filter control in a bar. */
export const filterPill =
  'flex h-9 w-auto max-w-56 shrink-0 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 text-[0.8125rem] font-medium transition-colors hover:bg-muted/60'
export const filterPillOn = 'border-primary/40 bg-primary/10 text-primary'

/**
 * The top of a list: a full-width search, then the filters as pills.
 * "Clear" shows only while something is filtered; the count of what is shown ends the row.
 */
export const FilterBar: React.FC<{
  /** Buttons at the end of the search row (e.g. "new"). */
  actions?: React.ReactNode
  active: boolean
  children: React.ReactNode
  count: string
  onClear: () => void
  onSearch: (value: string) => void // eslint-disable-line no-unused-vars
  search: string
  value: string
}> = ({ actions, active, children, count, onClear, onSearch, search, value }) => {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label={search}
            className="h-11 w-full rounded-xl bg-card ps-10 text-sm"
            onChange={(e) => onSearch(e.target.value)}
            placeholder={search}
            type="search"
            value={value}
          />
        </div>
        {actions}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {active && (
          <button
            className={cn(
              filterPill,
              'border-transparent bg-transparent text-muted-foreground hover:bg-destructive/10 hover:text-destructive-foreground',
            )}
            data-shortcut="clear"
            onClick={onClear}
            type="button"
          >
            <FilterX aria-hidden className="size-4" />
            {t('ptasks.clear')}
          </button>
        )}
        <p aria-live="polite" className="ms-auto px-1 text-xs text-muted-foreground">
          {count}
        </p>
      </div>
    </div>
  )
}

/** An on/off filter pill. */
export const TogglePill: React.FC<{
  children: React.ReactNode
  onChange: (on: boolean) => void
  on: boolean
}> = ({
  children,
  on,
  onChange, // eslint-disable-line no-unused-vars
}) => (
  <button
    aria-pressed={on}
    className={cn(filterPill, on && filterPillOn)}
    onClick={() => onChange(!on)}
    type="button"
  >
    {children}
  </button>
)
