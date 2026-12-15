'use client'

import { PenTool, Trash2, User, Users } from 'lucide-react'
import Link from 'next/link'
import React, { useMemo } from 'react'

import { EmptyTrashButton } from '@/components/shell/PersonalTrashControls'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { FilterBar, filterPill } from '@/components/ui/filter-bar'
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
  shareToken: null | string
  shares: { permission: 'edit' | 'view'; user: number }[]
  title: string
  trashedAt: null | string
  updatedAt: string
}

/** The user's whiteboards (or their trash) as a card grid: searchable and filterable. */
export const WhiteboardsTable: React.FC<{
  colleagues: Colleague[]
  rows: WhiteboardRow[]
  trash: boolean
  trashCount: number
}> = ({ colleagues, rows, trash, trashCount }) => {
  const { locale, t } = useI18n()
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
        : b.updatedAt.localeCompare(a.updatedAt),
    )
  }, [query, rows, scope, trash])
  const date = useMemo(
    () => new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }),
    [locale],
  )
  const digits = (n: number) => localizeDigits(String(n), locale)

  return (
    <>
      <PageHeader compactOnPhone subtitle={t('whiteboard.subtitle')} title={t('nav.whiteboard')} />
      <div className="tb-rise flex flex-col gap-3">
        <FilterBar
          fold={false}
          active={active}
          count={t('whiteboard.count', { n: digits(shown.length) })}
          onClear={() => {
            const next = new URLSearchParams(window.location.search)
            next.delete('q')
            next.delete('scope')
            replaceQuery(next.toString())
            setParams(next)
          }}
          onSearch={(value) => write('q', value)}
          search={t('whiteboard.search')}
          value={q}
        >
          {!trash && (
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
                    'flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:px-2.5',
                    scope === value && 'bg-primary/10 text-primary hover:text-primary',
                  )}
                  key={value}
                  onClick={() => write('scope', scope === value ? null : value)}
                  title={t(key)}
                  type="button"
                >
                  <Icon aria-hidden className="size-4" />
                  <span className="max-sm:hidden">{t(key)}</span>
                </button>
              ))}
            </div>
          )}
          <Link
            aria-pressed={trash}
            className={cn(
              'flex h-9 shrink-0 items-center gap-2 rounded-xl border bg-card px-3 text-[0.8125rem] font-medium transition-colors hover:bg-muted max-sm:size-9 max-sm:justify-center max-sm:px-0',
              trash && 'border-primary/40 bg-primary/10 text-primary',
            )}
            href={trash ? '/whiteboards' : '/whiteboards?view=trash'}
            title={t('list.trash')}
          >
            <Trash2 aria-hidden className="size-4" />
            <span className="max-sm:hidden">{t('list.trash')}</span>
            {trashCount > 0 && (
              <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums max-sm:hidden">
                {digits(trashCount)}
              </span>
            )}
          </Link>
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
              <WhiteboardCard board={board} colleagues={colleagues} date={date} digits={digits} key={board.id} trash={trash} />
            ))}
          </div>
        )}
      </div>
    </>
  )
}
