'use client'

import { ArrowUpDown, Check, PenTool, Plus, Trash2, User, Users } from 'lucide-react'
import Link from 'next/link'
import React, { useMemo } from 'react'

import { EmptyTrashButton } from '@/components/shell/PersonalTrashControls'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FilterBar, filterPill, useFilterFold } from '@/components/ui/filter-bar'
import { localizeDigits } from '@/lib/i18n/digits'
import { PERSONAL_TRASH_DAYS } from '@/lib/personalTrash'
import { normalize } from '@/lib/search'
import { replaceQuery } from '@/lib/taskFilters'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { WhiteboardCard } from './WhiteboardCard'

export type WhiteboardRow = {
  canEdit: boolean
  createdAt: string
  id: number
  /** The owner first, then the people it is shared with. */
  members: { avatarUrl: null | string; id: number; name: null | string }[]
  mine: boolean
  /** A small SVG of the board, drawn by Excalidraw's exporter. */
  preview: null | string
  /** The project it belongs to, if any. */
  project: null | { avatarUrl: null | string; color: null | string; name: string }
  shareToken: null | string
  shares: { permission: 'edit' | 'view'; user: number }[]
  title: string
  trashedAt: null | string
  updatedAt: string
}

const SORTS = ['updated', 'created', 'title'] as const

/** The user's whiteboards (or their trash) as a card grid: searchable and filterable. */
export const WhiteboardsTable: React.FC<{
  colleagues: Colleague[]
  rows: WhiteboardRow[]
  trash: boolean
  trashCount: number
}> = ({ colleagues, rows, trash, trashCount }) => {
  const { dir, locale, t } = useI18n()
  const filterFold = useFilterFold()
  // The filters live in the address (like the projects list); the trash is its own page view.
  const [params, setParams] = React.useState(() => new URLSearchParams())
  React.useEffect(() => setParams(new URLSearchParams(window.location.search)), [])
  const write = (key: string, value: null | string) => {
    const next = new URLSearchParams(window.location.search)
    if (value) next.set(key, value)
    else next.delete(key)
    replaceQuery(next.toString())
    setParams(next)
  }
  const q = params.get('q') ?? ''
  const scope = params.get('scope') ?? ''
  const sort = SORTS.find((s) => s === params.get('sort')) ?? 'updated'
  const active = Boolean(q || scope)

  const query = normalize(q)
  const shown = useMemo(() => {
    const filtered = rows.filter(
      (r) =>
        (!query || normalize(r.title).includes(query)) &&
        (scope !== 'mine' || r.mine) &&
        (scope !== 'shared' || !r.mine),
    )
    return [...filtered].sort((a, b) =>
      trash
        ? (b.trashedAt ?? '').localeCompare(a.trashedAt ?? '')
        : sort === 'title'
          ? a.title.localeCompare(b.title, locale)
          : sort === 'created'
            ? b.createdAt.localeCompare(a.createdAt)
            : b.updatedAt.localeCompare(a.updatedAt),
    )
  }, [locale, query, rows, scope, sort, trash])
  const date = useMemo(
    () => new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }),
    [locale],
  )
  const digits = (n: number) => localizeDigits(String(n), locale)

  const clear = () => {
    const next = new URLSearchParams(window.location.search)
    next.delete('q')
    next.delete('scope')
    replaceQuery(next.toString())
    setParams(next)
  }
  const pills = trash ? null : (
    <div className="flex h-9 items-center gap-0.5 rounded-full border bg-card p-0.5" role="group">
      {(
        [
          ['mine', User, 'list.scope.mine'],
          ['shared', Users, 'list.scope.shared'],
        ] as const
      ).map(([value, Icon, key]) => (
        <button
          aria-label={t(key)}
          aria-pressed={scope === value}
          className={cn(
            'flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground',
            scope === value && 'bg-primary/10 text-primary hover:text-primary',
          )}
          key={value}
          onClick={() => write('scope', scope === value ? null : value)}
          title={t(key)}
          type="button"
        >
          <Icon aria-hidden className="size-4" />
          {t(key)}
        </button>
      ))}
    </div>
  )
  const trashLink = (
    <Link
      aria-label={t('list.trash')}
      aria-pressed={trash}
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl border bg-card transition-colors hover:bg-muted sm:hidden',
        trash && 'border-primary/40 bg-primary/10 text-primary',
      )}
      href={trash ? '/whiteboards' : '/whiteboards?view=trash'}
      title={t('list.trash')}
    >
      <Trash2 aria-hidden className="size-4" />
    </Link>
  )

  return (
    <>
      {/* Phones: no title; sort, filters and the trash sit in the toolbar row under the search. */}
      <PageHeader
        actions={
          <div className="flex items-start gap-2">
            <Button asChild className="h-11 rounded-xl px-3" variant="outline">
              <Link
                aria-pressed={trash}
                className={cn(trash && 'border-primary/40 bg-primary/10 text-primary')}
                href={trash ? '/whiteboards' : '/whiteboards?view=trash'}
              >
                <Trash2 aria-hidden className="size-4" />
                {t('list.trash')}
                {trashCount > 0 && (
                  <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
                    {digits(trashCount)}
                  </span>
                )}
              </Link>
            </Button>
            <Button
              className="h-11 rounded-xl px-4 shadow-md shadow-primary/20"
              onClick={() => document.querySelector<HTMLElement>('[data-shortcut="new"]')?.click()}
              type="button"
            >
              <Plus aria-hidden className="size-4" />
              {t('whiteboard.new')}
            </Button>
          </div>
        }
        className="max-sm:hidden"
        subtitle={t('whiteboard.subtitle')}
        title={t('nav.whiteboard')}
      />
      <div className="tb-rise flex flex-col gap-3">
        <FilterBar
          {...filterFold.bar}
          hideCountOnPhone
          active={active}
          count={t('whiteboard.count', { n: digits(shown.length) })}
          onClear={clear}
          onSearch={(value) => write('q', value)}
          search={t('whiteboard.search')}
          value={q}
        >
          {pills}
          {trash && (
            <>
              <span
                className={cn(
                  filterPill,
                  'cursor-default border-transparent bg-transparent text-muted-foreground',
                )}
              >
                {t('list.trash.note', { n: digits(PERSONAL_TRASH_DAYS) })}
              </span>
              {rows.length > 0 && <EmptyTrashButton kind="whiteboards" />}
            </>
          )}
        </FilterBar>
        {/* Phones: no title or count; sort, filters and the trash sit in one row under the search. */}
        <div className="flex items-center justify-end gap-2 sm:hidden">
          <Button
            className={cn('h-9 rounded-xl px-4 shadow-md shadow-primary/20', !trash && 'me-auto')}
            onClick={() => document.querySelector<HTMLElement>('[data-shortcut="new"]')?.click()}
            type="button"
          >
            <Plus aria-hidden className="size-4" />
            {t('whiteboard.new')}
          </Button>
          {trash && (
            <span className="me-auto ps-1 text-xs text-muted-foreground">
              {t('list.trash.note', { n: digits(PERSONAL_TRASH_DAYS) })}
            </span>
          )}
          {trash && rows.length > 0 && <EmptyTrashButton kind="whiteboards" />}
          {!trash && (
            <DropdownMenu dir={dir}>
              <DropdownMenuTrigger
                aria-label={t('list.sort')}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border bg-card transition-colors hover:bg-muted"
                title={t('list.sort')}
                type="button"
              >
                <ArrowUpDown aria-hidden className="size-4 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {SORTS.map((value) => (
                  <DropdownMenuItem key={value} onSelect={() => write('sort', value)}>
                    <Check aria-hidden className={cn(sort !== value && 'opacity-0')} />
                    {t(`list.sort.${value}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {!trash && filterFold.toggle(active)}
          {trashLink}
        </div>
        {!trash && filterFold.below(pills, active, clear)}
        {shown.length === 0 ? (
          <EmptyState
            icon={trash ? Trash2 : PenTool}
            text={
              trash && !rows.length
                ? t('list.trash.empty')
                : rows.length
                  ? t('mindmaps.noResults')
                  : t('whiteboard.empty')
            }
          />
        ) : (
          <div className="tb-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((board) => (
              <WhiteboardCard
                board={board}
                colleagues={colleagues}
                date={date}
                digits={digits}
                key={board.id}
                trash={trash}
              />
            ))}
          </div>
        )}
      </div>
    </>
  )
}
