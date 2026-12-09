'use client'

import { ChevronDown } from 'lucide-react'
import React from 'react'

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatNumber } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export type FilterOption = {
  icon?: React.ReactNode
  label: string
  value: string
  /** Draws a divider above this option (to group, e.g., "me" options from people). */
  divider?: boolean
}

/* eslint-disable no-unused-vars */
type Props = {
  /** Shown when nothing is ticked (no filter), and as the first option that clears it. */
  allIcon?: React.ReactNode
  allLabel: string
  /** Classes for the closed control. */
  className?: string
  label: string
  onChange: (value: string[]) => void
  options: FilterOption[]
  value: string[]
}
/* eslint-enable no-unused-vars */

/**
 * A filter where several options can be ticked at once (a card matches any of them). Nothing
 * ticked means no filter. The menu stays open while ticking.
 */
export const MultiFilter: React.FC<Props> = ({
  allIcon,
  allLabel,
  className,
  label,
  onChange,
  options,
  value,
}) => {
  const { dir, locale, t } = useI18n()
  const chosen = options.filter((o) => value.includes(o.value))
  const toggle = (v: string) =>
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])

  return (
    <DropdownMenu dir={dir} modal={false}>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(
          'flex h-10 min-w-0 cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 text-sm transition-colors',
          className,
          chosen.length > 0 && 'border-primary/40 bg-primary/10 text-primary',
        )}
        title={label}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {chosen.length === 0 ? (
            <>
              {allIcon}
              <span className="truncate">{allLabel}</span>
            </>
          ) : chosen.length === 1 ? (
            <>
              {chosen[0]!.icon}
              <span className="truncate" dir="auto">
                {chosen[0]!.label}
              </span>
            </>
          ) : (
            <>
              <span className="flex shrink-0 items-center gap-0.5">
                {chosen.slice(0, 3).map((o) => (
                  <React.Fragment key={o.value}>{o.icon}</React.Fragment>
                ))}
              </span>
              <span className="truncate">
                {t('ptasks.selected', { n: formatNumber(chosen.length, locale) })}
              </span>
            </>
          )}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 min-w-56 overflow-y-auto">
        <DropdownMenuCheckboxItem
          checked={value.length === 0}
          onCheckedChange={() => onChange([])}
          onSelect={(e) => e.preventDefault()}
        >
          {allIcon}
          {allLabel}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {options.map((o) => (
          <React.Fragment key={o.value}>
            {o.divider && <DropdownMenuSeparator />}
            <DropdownMenuCheckboxItem
              checked={value.includes(o.value)}
              onCheckedChange={() => toggle(o.value)}
              onSelect={(e) => e.preventDefault()}
            >
              {o.icon}
              <span className="truncate" dir="auto">
                {o.label}
              </span>
            </DropdownMenuCheckboxItem>
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
