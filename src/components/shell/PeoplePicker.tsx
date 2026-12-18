'use client'

import { Plus, UserRoundPlus } from 'lucide-react'
import React from 'react'

import { Avatar } from '@/components/shell/Avatar'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatNumber } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export type Person = { avatarUrl: null | string; display: string; id: number; name: null | string }

/** Picks several people from a list: overlapping avatars, or `empty` while none is picked. */
export const PeoplePicker: React.FC<{
  disabled?: boolean
  empty: string
  label: string
  meId?: number
  onChange: (ids: number[]) => void
  people: Person[]
  value: number[]
}> = ({ disabled, empty, label, meId, onChange, people, value }) => {
  const { dir, locale, t } = useI18n()
  const chosen = people.filter((p) => value.includes(p.id))
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  return (
    <DropdownMenu dir={dir}>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(
          'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-muted/60 px-3 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-default disabled:opacity-70',
          chosen.length > 0 && 'bg-transparent px-0.5',
        )}
        disabled={disabled}
        title={chosen.map((p) => p.display).join('، ') || empty}
      >
        {chosen.length ? (
          <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
            {chosen.slice(0, 6).map((p, i, all) => (
              <Avatar className="size-8 ring-2 ring-card" id={p.id} key={p.id} name={p.name} src={p.avatarUrl} tone={[i, all.length]} />
            ))}
            {chosen.length > 6 && (
              <span className="grid size-8 place-items-center rounded-full bg-muted text-[0.65rem] font-medium ring-2 ring-card">
                +{formatNumber(chosen.length - 6, locale)}
              </span>
            )}
            {!disabled && (
              <span className="ms-1 grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
                <Plus aria-hidden className="size-3.5" />
              </span>
            )}
          </span>
        ) : (
          <>
            <UserRoundPlus aria-hidden className="size-4" />
            {empty}
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-64">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        {people.map((p) => (
          <DropdownMenuCheckboxItem
            checked={value.includes(p.id)}
            key={p.id}
            onCheckedChange={() => toggle(p.id)}
            onSelect={(e) => e.preventDefault()}
          >
            <Avatar className="size-6" id={p.id} name={p.name} src={p.avatarUrl} />
            <span className="truncate" dir="auto">
              {p.display}
            </span>
            {p.id === meId && <span className="text-xs text-muted-foreground">{t('card.new.me')}</span>}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
