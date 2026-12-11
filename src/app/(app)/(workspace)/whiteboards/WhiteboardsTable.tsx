'use client'

import type { ColumnDef } from '@tanstack/react-table'
import { PenTool, Trash2, User, Users } from 'lucide-react'
import Link from 'next/link'
import React, { useMemo } from 'react'

import { Avatar } from '@/components/shell/Avatar'
import {
  EmptyTrashButton,
  TrashButton,
  TrashRowActions,
} from '@/components/shell/PersonalTrashControls'
import { ShareButton } from '@/components/shell/ShareDialog'
import { PageHeader } from '@/components/shell/Page'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/ui/data-table'
import { FilterBar, filterPill, TogglePill } from '@/components/ui/filter-bar'
import { localizeDigits } from '@/lib/i18n/digits'
import { daysLeft, PERSONAL_TRASH_DAYS } from '@/lib/personalTrash'
import { normalize } from '@/lib/search'
import { replaceQuery } from '@/lib/taskFilters'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { RenameWhiteboard, WhiteboardLinkButton } from './WhiteboardControls'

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

/** The user's whiteboards (or their trash) as a table: searchable, filterable, sortable. */
export const WhiteboardsTable: React.FC<{
  colleagues: Colleague[]
  /** The "new" button. */
  create: React.ReactNode
  rows: WhiteboardRow[]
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

  const columns = useMemo<ColumnDef<WhiteboardRow>[]>(() => {
    const name: ColumnDef<WhiteboardRow> = {
      accessorKey: 'title',
      cell: ({ row: { original: b } }) => {
        const inner = (
          <>
            <span className="tb-wb-preview grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted/30 p-1 text-teal-500">
              {b.preview ? (
                // The SVG comes from Excalidraw's exporter, saved by an editor of this board;
                // shown as an image, so no script inside it can run.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt=""
                  className="max-h-full max-w-full object-contain dark:invert"
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(b.preview)}`}
                />
              ) : (
                <PenTool aria-hidden className="size-4" />
              )}
            </span>
            <span className="[overflow-wrap:anywhere]" dir="auto">
              {b.title}
            </span>
            {!b.canEdit && (
              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {t('whiteboard.viewOnly')}
              </span>
            )}
          </>
        )
        return trash ? (
          <span className="flex min-w-48 items-center gap-3 font-bold">{inner}</span>
        ) : (
          <Link
            className="flex min-w-48 items-center gap-3 font-bold hover:text-primary"
            data-shortcut="item"
            href={`/whiteboards/${b.id}`}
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
    ): ColumnDef<WhiteboardRow> => ({
      accessorFn: (b) => (b[key] ? Date.parse(b[key]!) : undefined),
      cell: ({ row: { original: b } }) => (
        <span className={muted}>{b[key] ? date.format(new Date(b[key]!)) : ''}</span>
      ),
      header,
      id: key,
      sortUndefined: 'last',
    })
    const actions: ColumnDef<WhiteboardRow> = {
      cell: ({ row: { original: b } }) => {
        if (!b.mine && !(b.canEdit && !trash)) return null
        return (
          <span className="flex items-center justify-end gap-1">
            {trash ? (
              <TrashRowActions id={b.id} kind="whiteboards" />
            ) : (
              <>
                {b.canEdit && <RenameWhiteboard id={b.id} title={b.title} />}
                {b.mine && <TrashButton id={b.id} kind="whiteboards" />}
              </>
            )}
          </span>
        )
      },
      enableSorting: false,
      header: () => <span className="sr-only">{t('team.col.actions')}</span>,
      id: 'actions',
      meta: { className: 'w-56' },
    }
    const members: ColumnDef<WhiteboardRow> = {
      accessorFn: (b) => b.members.length,
      cell: ({ row: { original: b } }) => {
        const faces = b.members.slice(0, 4)
        const more = b.members.length - faces.length
        return (
          <span
            className="flex items-center gap-2"
            title={t('mindmaps.members', { n: digits(b.members.length) })}
          >
            {b.mine && (
              <ShareButton
                collection="whiteboards"
                colleagues={colleagues}
                compact
                id={b.id}
                shares={b.shares}
                title={b.title}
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
    }
    return trash
      ? [
          name,
          when('trashedAt', t('list.col.trashed')),
          {
            accessorFn: (b) => (b.trashedAt ? daysLeft(b.trashedAt) : 0),
            cell: ({ row: { original: b } }) => (
              <span className={muted}>
                {b.trashedAt ? t('list.trash.daysLeft', { n: digits(daysLeft(b.trashedAt)) }) : ''}
              </span>
            ),
            header: t('list.col.daysLeft'),
            id: 'daysLeft',
          },
          actions,
        ]
      : [
          name,
          members,
          {
            accessorFn: (b) => Number(b.mine),
            cell: ({ row: { original: b } }) =>
              b.mine ? (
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
            accessorFn: (b) => (b.shareToken ? 1 : 0),
            cell: ({ row: { original: b } }) =>
              b.mine ? (
                <span className="flex items-center gap-1">
                  <WhiteboardLinkButton
                    copyPrefix="/w/"
                    id={b.id}
                    title={b.title}
                    token={b.shareToken}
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
                href={trash ? '/whiteboards' : '/whiteboards?view=trash'}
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
        subtitle={t('whiteboard.subtitle')}
        title={t('nav.whiteboard')}
      />
      <div className="tb-rise flex flex-col gap-3">
        <FilterBar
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
              {rows.length > 0 && <EmptyTrashButton kind="whiteboards" />}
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
                : t('whiteboard.empty')
          }
          getRowId={(b) => String(b.id)}
          initialSorting={
            trash ? [{ desc: true, id: 'trashedAt' }] : [{ desc: true, id: 'updatedAt' }]
          }
          label={t('nav.whiteboard')}
        />
      </div>
    </>
  )
}
