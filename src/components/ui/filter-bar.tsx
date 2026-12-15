'use client'

import { FilterX, Search, SlidersHorizontal } from 'lucide-react'
import React, { useState } from 'react'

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
  count?: string
  /** Phones: the filter button and `actions` take the first row, the search the one below. */
  searchLast?: boolean
  /** With `searchLast`: the filter button sits after the first action (give later actions `max-sm:order-3`). */
  filterLast?: boolean
  /** False when `children` is already short enough to always show (no fold button, never hidden on phones). */
  fold?: boolean
  /** The caller draws the phone filter button itself (see `FilterToggle`) and owns the open state. */
  hideToggle?: boolean
  /** Phones: `children` show elsewhere (under the table's toolbar), not in this bar. */
  detached?: boolean
  hideCountOnPhone?: boolean
  onOpenChange?: (open: boolean) => void // eslint-disable-line no-unused-vars
  /** With `onOpenChange`: whether the folded filters are open. */
  open?: boolean
  onClear: () => void
  onSearch: (value: string) => void // eslint-disable-line no-unused-vars
  search: string
  value: string
}> = ({
  actions,
  active,
  children,
  count,
  fold = true,
  filterLast,
  hideToggle,
  detached,
  hideCountOnPhone,
  onClear,
  onOpenChange,
  onSearch,
  open: openProp,
  search,
  searchLast,
  value,
}) => {
  const { t } = useI18n()
  // Phones: the filter pills fold behind one button; a dot on it says a filter is on.
  const [ownOpen, setOwnOpen] = useState(false)
  const open = openProp ?? ownOpen
  const setOpen = (next: ((v: boolean) => boolean) | boolean) => {
    const value = typeof next === 'function' ? next(open) : next
    setOwnOpen(value)
    onOpenChange?.(value)
  }
  return (
    <div className="flex flex-col gap-2.5 max-sm:gap-1">
      <div className={cn('flex flex-wrap items-center gap-2', searchLast && 'max-sm:gap-y-6')}>
        <div
          className={cn(
            'relative min-w-56 flex-1 max-sm:min-w-0',
            searchLast &&
              cn('max-sm:basis-full', filterLast ? 'max-sm:order-4' : 'max-sm:order-last'),
          )}
        >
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
        {fold && !hideToggle && (
          <FilterToggle
            active={active}
            className={
              searchLast
                ? cn('max-sm:size-9', filterLast ? 'max-sm:order-2' : 'max-sm:order-first')
                : undefined
            }
            onClick={() => setOpen((v) => !v)}
            open={open}
          />
        )}
        {actions}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className={cn('contents', (detached || (fold && !open)) && 'max-sm:hidden')}>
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
        </div>
        {/* Omitted (not just empty) when count="": an empty auto-margin item would still
            soak up the row's slack space, leaving nothing for a flex-1 sibling to grow into. */}
        {count && (
          <p
            aria-live="polite"
            className={cn(
              'ms-auto px-1 text-xs text-muted-foreground',
              hideCountOnPhone && 'max-sm:hidden',
            )}
          >
            {count}
          </p>
        )}
      </div>
    </div>
  )
}

/** The phone button that folds the filter pills open; a dot says a filter is on. */
export const FilterToggle: React.FC<{
  active: boolean
  className?: string
  onClick: () => void
  open: boolean
}> = ({ active, className, onClick, open }) => {
  const { t } = useI18n()
  return (
    <button
      aria-expanded={open}
      aria-label={t('ptasks.filters')}
      className={cn(
        'relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl border bg-card sm:hidden',
        (open || active) && 'border-primary/40 bg-primary/10 text-primary',
        className,
      )}
      onClick={onClick}
      type="button"
    >
      <SlidersHorizontal aria-hidden className="size-4" />
      {active && (
        <span aria-hidden className="absolute end-1.5 top-1.5 size-2 rounded-full bg-primary" />
      )}
    </button>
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

/**
 * Phones: the filter button sits beside the sort button above the cards (`DataTable` `toolbar`),
 * so the search box can take the whole row. Spread `bar` on the `FilterBar`, pass `toggle` to the table.
 */
export const useFilterFold = () => {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return {
    bar: { detached: true, hideToggle: true, onOpenChange: setOpen, open },
    /** Phones: the opened filters, under the toolbar row. */
    below: (pills: React.ReactNode, active: boolean, onClear: () => void) =>
      open ? (
        <div className="flex flex-wrap items-center gap-2">
          {pills}
          {active && (
            <button
              className={cn(filterPill, 'border-transparent bg-transparent text-muted-foreground')}
              onClick={onClear}
              type="button"
            >
              <FilterX aria-hidden className="size-4" />
              {t('ptasks.clear')}
            </button>
          )}
        </div>
      ) : null,
    toggle: (active: boolean) => (
      <FilterToggle
        active={active}
        className="max-sm:size-9"
        onClick={() => setOpen((v) => !v)}
        open={open}
      />
    ),
  }
}
