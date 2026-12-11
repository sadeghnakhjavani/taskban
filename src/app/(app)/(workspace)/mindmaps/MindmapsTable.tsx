'use client'

import type { ColumnDef } from '@tanstack/react-table'
import { Network, Trash2, User, Users } from 'lucide-react'
import Link from 'next/link'
import React, { useMemo } from 'react'

import { RenameMindmap } from './MindmapControls'
import { MindmapLinkButton } from '@/components/mindmap/MindmapLink'
import {
  EmptyTrashButton,
  TrashButton,
  TrashRowActions,
} from '@/components/shell/PersonalTrashControls'
import { Avatar } from '@/components/shell/Avatar'
import { ShareButton } from '@/components/shell/ShareDialog'
import { PageHeader } from '@/components/shell/Page'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/ui/data-table'
import { FilterBar, filterPill, TogglePill } from '@/components/ui/filter-bar'
import { cn } from '@/utilities/cn'
import { daysLeft } from '@/lib/personalTrash'
import { localizeDigits } from '@/lib/i18n/digits'
import { normalize } from '@/lib/search'
import { replaceQuery } from '@/lib/taskFilters'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { PERSONAL_TRASH_DAYS } from '@/lib/personalTrash'

export type MindmapRow = {
  createdAt: string
  id: number
  /** The owner first, then the people it is shared with. */
  members: { avatarUrl: null | string; id: number; name: null | string }[]
  mine: boolean
  shareToken: null | string
  shares: { permission: 'edit' | 'view'; user: number }[]
  title: string
  trashedAt: null | string
  updatedAt: string
}

/** The user's mind maps (or their trash) as a table: searchable, filterable, sortable. */
export const MindmapsTable: React.FC<{
  colleagues: Colleague[]
  /** The "new" button. */
  create: React.ReactNode
  rows: MindmapRow[]
  trash: boolean
  trashCount: number
}> = ({ colleagues, create, rows, trash, trashCount }) => {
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
  const shown = rows.filter(
    (r) =>
      (!query || normalize(r.title).includes(query)) &&
      (scope !== 'mine' || r.mine) &&
      (scope !== 'shared' || !r.mine),
  )
  const date = useMemo(
    () => new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }),
    [locale],
  )
  const digits = (n: number) => localizeDigits(String(n), locale)
  const muted = 'text-xs whitespace-nowrap text-muted-foreground'

  const columns = useMemo<ColumnDef<MindmapRow>[]>(() => {
    const name: ColumnDef<MindmapRow> = {
      accessorKey: 'title',
      cell: ({ row: { original: m } }) => {
        const inner = (
          <>
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-fuchsia-500/10 text-fuchsia-500">
              <Network aria-hidden className="size-4" />
            </span>
            <span className="[overflow-wrap:anywhere]" dir="auto">
              {m.title}
            </span>
          </>
        )
        return trash ? (
          <span className="flex min-w-48 items-center gap-3 font-bold">{inner}</span>
        ) : (
          <Link
            aria-label={t('mindmaps.open', { title: m.title })}
            className="flex min-w-48 items-center gap-3 font-bold hover:text-primary"
            data-shortcut="item"
            href={`/mindmaps/${m.id}`}
          >
            {inner}
          </Link>
        )
      },
      header: t('list.col.title'),
      sortingFn: (a, b) => a.original.title.localeCompare(b.original.title, locale),
    }
    const when = (
      key: 'createdAt' | 'trashedAt' | 'updatedAt',
      header: string,
    ): ColumnDef<MindmapRow> => ({
      accessorFn: (m) => (m[key] ? Date.parse(m[key]!) : undefined),
      cell: ({ row: { original: m } }) => (
        <span className={muted}>{m[key] ? date.format(new Date(m[key]!)) : ''}</span>
      ),
      header,
      id: key,
      sortUndefined: 'last',
    })
    const actions: ColumnDef<MindmapRow> = {
      cell: ({ row: { original: m } }) =>
        m.mine ? (
          <span className="flex items-center justify-end gap-1">
            {trash ? (
              <TrashRowActions id={m.id} kind="mindmaps" />
            ) : (
              <>
                <RenameMindmap id={m.id} title={m.title} />
                <TrashButton id={m.id} kind="mindmaps" />
              </>
            )}
          </span>
        ) : null,
      enableSorting: false,
      header: () => <span className="sr-only">{t('team.col.actions')}</span>,
      id: 'actions',
      meta: { className: 'w-56' },
    }
    return trash
      ? [
          name,
          when('trashedAt', t('list.col.trashed')),
          {
            accessorFn: (m) => (m.trashedAt ? daysLeft(m.trashedAt) : 0),
            cell: ({ row: { original: m } }) => (
              <span className={muted}>
                {m.trashedAt ? t('list.trash.daysLeft', { n: digits(daysLeft(m.trashedAt)) }) : ''}
              </span>
            ),
            header: t('list.col.daysLeft'),
            id: 'daysLeft',
          },
          actions,
        ]
      : [
          name,
          {
            accessorFn: (m) => m.members.length,
            cell: ({ row: { original: m } }) => {
              const faces = m.members.slice(0, 4)
              const more = m.members.length - faces.length
              return (
                <span
                  className="flex items-center gap-2"
                  title={t('mindmaps.members', { n: digits(m.members.length) })}
                >
                  {m.mine && (
                    <ShareButton
                      collection="mindmaps"
                      colleagues={colleagues}
                      compact
                      id={m.id}
                      shares={m.shares}
                      title={m.title}
                    />
                  )}
                  <span className="flex [&>*+*]:-ms-1.5">
                    {faces.map((p) => (
                      <Avatar
                        className="size-7 rounded-full ring-2 ring-card"
                        id={p.id}
                        key={p.id}
                        name={p.name}
                        src={p.avatarUrl}
                      />
                    ))}
                  </span>
                  {more > 0 && (
                    <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                      +{digits(more)}
                    </span>
                  )}
                </span>
              )
            },
            header: t('list.col.members'),
            id: 'members',
          },
          {
            accessorFn: (m) => Number(m.mine),
            cell: ({ row: { original: m } }) =>
              m.mine ? (
                <span className={muted}>{t('list.owner.me')}</span>
              ) : (
                <span className={cn(muted, 'inline-flex items-center gap-1.5')}>
                  <Users aria-hidden className="size-3.5" />
                  {t('share.sharedWithMe')}
                </span>
              ),
            header: t('list.col.owner'),
            id: 'owner',
          },
          when('updatedAt', t('list.col.updated')),
          when('createdAt', t('list.col.created')),
          {
            accessorFn: (m) => (m.shareToken ? 1 : 0),
            cell: ({ row: { original: m } }) =>
              m.mine ? (
                <span className="flex items-center gap-1">
                  <MindmapLinkButton
                    copyPrefix="/mm/"
                    id={m.id}
                    title={m.title}
                    token={m.shareToken}
                  />
                </span>
              ) : null,
            header: t('list.col.publicLink'),
            id: 'publicLink',
          },
          actions,
        ]
  }, [colleagues, date, locale, t, trash])

  return (
    <>
      <PageHeader
        actions={
          <div className="flex items-start gap-2">
            <Button
              asChild
              className={cn(
                'h-11 rounded-xl px-3',
                trash && 'border-primary/40 bg-primary/10 text-primary',
              )}
              variant="outline"
            >
              <Link
                aria-pressed={trash}
                href={trash ? '/mindmaps' : '/mindmaps?view=trash'}
                title={t('list.trash')}
              >
                <Trash2 aria-hidden className="size-4" />
                <span className="hidden sm:inline">{t('list.trash')}</span>
                {trashCount > 0 && (
                  <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
                    {digits(trashCount)}
                  </span>
                )}
              </Link>
            </Button>
            {create}
          </div>
        }
        subtitle={t('mindmaps.subtitle')}
        title={t('nav.mindmaps')}
      />
      <div className="tb-rise flex flex-col gap-3">
        <FilterBar
          active={active}
          count={t('mindmaps.count', { n: digits(shown.length) })}
          onClear={() => {
            const next = new URLSearchParams(window.location.search)
            next.delete('q')
            next.delete('scope')
            replaceQuery(next.toString())
            setParams(next)
          }}
          onSearch={(value) => write('q', value)}
          search={t('mindmaps.search')}
          value={q}
        >
          {!trash && (
            <>
              <TogglePill
                on={scope === 'mine'}
                onChange={(on) => write('scope', on ? 'mine' : null)}
              >
                <User aria-hidden className="size-4" />
                {t('list.scope.mine')}
              </TogglePill>
              <TogglePill
                on={scope === 'shared'}
                onChange={(on) => write('scope', on ? 'shared' : null)}
              >
                <Users aria-hidden className="size-4" />
                {t('list.scope.shared')}
              </TogglePill>
            </>
          )}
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
              {rows.length > 0 && <EmptyTrashButton kind="mindmaps" />}
            </>
          )}
        </FilterBar>
        <DataTable
          columns={columns}
          data={shown}
          empty={
            trash && !rows.length
              ? t('list.trash.empty')
              : rows.length
                ? t('mindmaps.noResults')
                : t('mindmaps.empty')
          }
          getRowId={(m) => String(m.id)}
          initialSorting={
            trash ? [{ desc: true, id: 'trashedAt' }] : [{ desc: true, id: 'updatedAt' }]
          }
          label={t('nav.mindmaps')}
        />
      </div>
    </>
  )
}
