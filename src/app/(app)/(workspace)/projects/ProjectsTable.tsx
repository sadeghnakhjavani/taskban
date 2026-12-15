'use client'

import type { ColumnDef } from '@tanstack/react-table'
import { CircleDot, ListTodo, Pencil, Pin, Trash2, Users } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'

import { MultiFilter } from '@/components/board/MultiFilter'
import { Avatar } from '@/components/shell/Avatar'
import { percentOf } from '@/components/shell/ProgressBar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { DataTable } from '@/components/ui/data-table'
import { FilterBar, filterPill, TogglePill } from '@/components/ui/filter-bar'
import { formatNumber } from '@/lib/i18n/messages'
import { timeAgo } from '@/lib/i18n/relative'
import { normalize } from '@/lib/search'
import { replaceQuery } from '@/lib/taskFilters'
import type { Teammate, WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { PinButton } from '../PinButton'
import { DeleteDialog, SettingsDialog } from './[id]/ProjectNav'

export type ProjectRow = WorkspaceProject & {
  /** Project admin or workspace owner. */
  canEdit: boolean
  done: number
  lastDoneAt: null | string
  myOpen: number
  total: number
}

const STATES = ['active', 'done', 'empty'] as const
const stateOf = (p: ProjectRow): (typeof STATES)[number] =>
  !p.total ? 'empty' : p.done === p.total ? 'done' : 'active'

const MAX_FACES = 4

/** Every project of the workspace, searchable, filterable and sortable; pinned ones stay on top. */
export const ProjectsTable: React.FC<{
  /** Only the workspace owner moves a project to the trash. */
  canDelete: boolean
  people: Teammate[]
  projects: ProjectRow[]
}> = ({ canDelete, people, projects }) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  // The filters live in the address, so a link can open the list filtered and nothing is stored.
  const params = useSearchParams()
  const q = params.get('q') ?? ''
  const states = params.getAll('state')
  const members = params.getAll('member')
  const pinnedOnly = params.get('pinned') === '1'
  const mineOnly = params.get('mine') === '1'
  const write = (key: string, values: string[]) => {
    const next = new URLSearchParams(window.location.search)
    next.delete(key)
    for (const value of values) next.append(key, value)
    replaceQuery(next.toString())
  }
  const setQ = (value: string) => write('q', value ? [value] : [])
  const setStates = (value: string[]) => write('state', value)
  const setMembers = (value: string[]) => write('member', value)
  const setPinnedOnly = (on: boolean) => write('pinned', on ? ['1'] : [])
  const setMineOnly = (on: boolean) => write('mine', on ? ['1'] : [])
  // Pins flipped here, until the refreshed list arrives.
  // The row whose edit or delete dialog is open (kept while it closes).
  const [target, setTarget] = useState<null | ProjectRow>(null)
  const [dialog, setDialog] = useState<'delete' | 'edit' | null>(null)
  const [pins, setPins] = useState<Record<number, boolean>>({})
  useEffect(() => setPins({}), [projects])

  const rows = useMemo(
    () => projects.map((p) => ({ ...p, pinned: pins[p.id] ?? p.pinned })),
    [projects, pins],
  )
  const query = normalize(q)
  const shown = rows.filter(
    (p) =>
      (!query || normalize(p.name).includes(query)) &&
      (!states.length || states.includes(stateOf(p))) &&
      (!members.length || members.some((id) => p.memberIds.includes(Number(id)))) &&
      (!pinnedOnly || p.pinned) &&
      (!mineOnly || p.myOpen > 0),
  )
  const active = Boolean(q || states.length || members.length || pinnedOnly || mineOnly)

  const columns = useMemo<ColumnDef<ProjectRow>[]>(
    () => [
      {
        cell: ({ row: { original: p } }) => (
          <PinButton
            onChange={(pinned) => setPins((all) => ({ ...all, [p.id]: pinned }))}
            pinned={p.pinned}
            projectId={p.id}
          />
        ),
        enableSorting: false,
        header: () => <span className="sr-only">{t('card.pin')}</span>,
        id: 'pin',
        meta: { className: 'w-14 ps-2 pe-0' },
      },
      {
        accessorKey: 'name',
        cell: ({ row: { original: p } }) => (
          <Link
            data-shortcut="item"
            className="flex min-w-48 items-center gap-3 font-bold hover:text-primary"
            href={`/projects/${p.id}`}
          >
            <ProjectAvatar color={p.color} name={p.name} src={p.avatarUrl} />
            <span className="[overflow-wrap:anywhere]" dir={dir}>
              {p.name}
            </span>
          </Link>
        ),
        header: t('projects.col.name'),
        sortingFn: (a, b) => a.original.name.localeCompare(b.original.name, locale),
      },
      {
        accessorKey: 'members',
        cell: ({ row: { original: p } }) => {
          const faces = people
            .filter((person) => p.memberIds.includes(person.id))
            .slice(0, MAX_FACES)
          const more = p.members - faces.length
          return (
            <span
              className="flex items-center gap-2"
              title={t('projects.members', { n: p.members })}
            >
              <span className="flex [&>*+*]:-ms-1.5">
                {faces.map((person) => (
                  <Avatar
                    className="size-7 rounded-full ring-2 ring-card"
                    id={person.id}
                    key={person.id}
                    name={person.name}
                    src={person.avatarUrl}
                  />
                ))}
              </span>
              <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                {more > 0
                  ? `+${formatNumber(more, locale)}`
                  : faces.length
                    ? ''
                    : formatNumber(p.members, locale)}
              </span>
            </span>
          )
        },
        header: t('projects.col.members'),
      },
      {
        accessorFn: (p) => percentOf(p.progressDone, p.progressTotal),
        cell: ({ getValue, row: { original: p } }) => {
          const value = getValue<number>()
          return (
            <span className="flex min-w-36 items-center gap-2">
              <span
                aria-label={t('card.progress')}
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={value}
                className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
                role="progressbar"
              >
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${value}%` }}
                />
              </span>
              <span className="w-10 text-end text-xs font-bold tabular-nums">
                {formatNumber(value, locale)}
                {locale === 'fa' ? '٪' : '%'}
              </span>
            </span>
          )
        },
        header: t('projects.col.progress'),
        id: 'progress',
      },
      {
        accessorKey: 'done',
        cell: ({ row: { original: p } }) => (
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            {p.total ? t('card.doneBadge', { done: p.done, total: p.total }) : t('card.noTasks')}
          </span>
        ),
        header: t('projects.col.tasks'),
      },
      {
        accessorKey: 'myOpen',
        cell: ({ row: { original: p } }) =>
          p.myOpen > 0 ? (
            <span className="inline-block min-w-7 rounded-full bg-primary/10 px-2 py-0.5 text-center text-xs font-bold text-primary tabular-nums">
              {formatNumber(p.myOpen, locale)}
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        header: t('projects.col.mine'),
      },
      {
        accessorFn: (p) => (p.lastDoneAt ? Date.parse(p.lastDoneAt) : undefined),
        cell: ({ row: { original: p } }) => (
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            {p.lastDoneAt ? (
              <time dateTime={p.lastDoneAt} suppressHydrationWarning>
                {t('card.lastDoneAgo', { time: timeAgo(p.lastDoneAt, locale) })}
              </time>
            ) : (
              t('card.neverDone')
            )}
          </span>
        ),
        header: t('projects.col.lastDone'),
        id: 'lastDone',
        sortUndefined: 'last',
      },
      ...(canDelete || projects.some((p) => p.canEdit)
        ? ([
            {
              cell: ({ row: { original: p } }) => {
                const open = (kind: 'delete' | 'edit') => {
                  setTarget(p)
                  setDialog(kind)
                }
                const button =
                  'grid size-9 cursor-pointer place-items-center rounded-xl text-muted-foreground transition-colors'
                return (
                  <span className="flex items-center justify-end gap-1">
                    {p.canEdit && (
                      <button
                        aria-label={`${t('project.settings')}: ${p.name}`}
                        className={cn(button, 'hover:bg-primary/10 hover:text-primary')}
                        onClick={() => open('edit')}
                        title={t('project.settings')}
                        type="button"
                      >
                        <Pencil aria-hidden className="size-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        aria-label={`${t('project.delete')}: ${p.name}`}
                        className={cn(
                          button,
                          'hover:bg-destructive/10 hover:text-destructive-foreground',
                        )}
                        onClick={() => open('delete')}
                        title={t('project.delete')}
                        type="button"
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </button>
                    )}
                  </span>
                )
              },
              enableSorting: false,
              header: () => <span className="sr-only">{t('team.col.actions')}</span>,
              id: 'actions',
              meta: { className: 'w-24' },
            },
          ] satisfies ColumnDef<ProjectRow>[])
        : []),
    ],
    [canDelete, locale, people, projects, t],
  )

  const withProjects = people.filter((person) =>
    projects.some((p) => p.memberIds.includes(person.id)),
  )

  return (
    <div className="tb-rise flex flex-col gap-3">
      <FilterBar
        active={active}
        count={t('projects.count', { n: shown.length })}
        onClear={() => replaceQuery('')}
        onSearch={setQ}
        search={t('projects.search')}
        value={q}
      >
        <TogglePill on={pinnedOnly} onChange={setPinnedOnly}>
          <Pin aria-hidden className="size-4" />
          {t('projects.filter.pinned')}
        </TogglePill>
        <MultiFilter
          allIcon={<Users aria-hidden className="size-4" />}
          allLabel={t('projects.filter.members')}
          className={filterPill}
          label={t('projects.filter.member')}
          onChange={setMembers}
          options={withProjects.map((person) => ({
            icon: (
              <Avatar className="size-5" id={person.id} name={person.name} src={person.avatarUrl} />
            ),
            label: person.name || person.mobile,
            value: String(person.id),
          }))}
          value={members}
        />
        <MultiFilter
          allIcon={<CircleDot aria-hidden className="size-4" />}
          allLabel={t('projects.state.all')}
          className={filterPill}
          label={t('projects.state')}
          onChange={setStates}
          options={STATES.map((s) => ({ label: t(`projects.state.${s}`), value: s }))}
          value={states}
        />
        <TogglePill on={mineOnly} onChange={setMineOnly}>
          <ListTodo aria-hidden className="size-4" />
          {t('projects.filter.mine')}
        </TogglePill>
      </FilterBar>
      <DataTable
        columns={columns}
        data={shown}
        empty={t('projects.noMatch')}
        getRowId={(p) => String(p.id)}
        label={t('nav.projects')}
        onRowClick={(p) => router.push(`/projects/${p.id}`)}
        pinned={(p) => p.pinned}
      />
      {target && (
        <>
          <SettingsDialog
            key={`edit-${target.id}`}
            onOpenChange={(open) => !open && setDialog(null)}
            open={dialog === 'edit'}
            project={target}
          />
          <DeleteDialog
            key={`delete-${target.id}`}
            onOpenChange={(open) => !open && setDialog(null)}
            open={dialog === 'delete'}
            project={target}
          />
        </>
      )}
    </div>
  )
}
