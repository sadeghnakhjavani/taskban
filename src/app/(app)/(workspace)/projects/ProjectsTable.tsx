'use client'

import type { ColumnDef } from '@tanstack/react-table'
import {
  CircleDot,
  EllipsisVertical,
  ListTodo,
  Pencil,
  Pin,
  PinOff,
  Trash2,
  Users,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import React, { useCallback, useEffect, useMemo, useState } from 'react'

import { MultiFilter } from '@/components/board/MultiFilter'
import { Avatar } from '@/components/shell/Avatar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { DataTable } from '@/components/ui/data-table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FilterBar, filterPill, TogglePill, useFilterFold } from '@/components/ui/filter-bar'
import { formatNumber } from '@/lib/i18n/messages'
import { timeAgo } from '@/lib/i18n/relative'
import { normalize } from '@/lib/search'
import { replaceQuery } from '@/lib/taskFilters'
import type { Teammate, WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { toast } from 'sonner'

import { setProjectPinned } from '@/app/(app)/actions'

import { SortablePins } from '@/components/shell/SortablePins'

import { PinButton } from '../PinButton'
import { ProjectTile } from '../ProjectTile'
import { DeleteDialog, SettingsDialog } from './[id]/ProjectNav'
import { MineMark, TaskBar } from './TaskBar'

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
  /** Phones: the page's buttons (new, trash), in the toolbar row. */
  mobileEnd?: React.ReactNode
  mobileStart?: React.ReactNode
  /** Phones: a line under the toolbar row (the free plan's limit). */
  mobileNote?: React.ReactNode
  people: Teammate[]
  projects: ProjectRow[]
}> = ({ canDelete, mobileEnd, mobileNote, mobileStart, people, projects }) => {
  const { dir, locale, t } = useI18n()
  const filterFold = useFilterFold()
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
  // The row whose edit or delete dialog is open (kept while it closes).
  const [target, setTarget] = useState<null | ProjectRow>(null)
  const [dialog, setDialog] = useState<'delete' | 'edit' | null>(null)
  // Pins flipped here, until the refreshed list arrives.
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

  /** The ⋮ menu of a project, for the table and the phone rows alike. */
  const menu = useCallback(
    (p: ProjectRow) => {
      const open = (kind: 'delete' | 'edit') => {
        setTarget(p)
        setDialog(kind)
      }
      return (
        <DropdownMenu dir={dir} modal={false}>
          <DropdownMenuTrigger
            aria-label={`${t('project.menu')}: ${p.name}`}
            className="relative z-10 grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            type="button"
          >
            <EllipsisVertical aria-hidden className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                const next = !p.pinned
                setPins((all) => ({ ...all, [p.id]: next }))
                setProjectPinned(p.id, next)
                  .then(() => router.refresh())
                  .catch(() => {
                    setPins((all) => ({ ...all, [p.id]: !next }))
                    toast.error(t('common.error'))
                  })
              }}
            >
              {p.pinned ? (
                <PinOff aria-hidden className="size-4" />
              ) : (
                <Pin aria-hidden className="size-4" />
              )}
              {t(p.pinned ? 'card.unpin' : 'card.pin')}
            </DropdownMenuItem>
            {p.canEdit && (
              <DropdownMenuItem onSelect={() => open('edit')}>
                <Pencil aria-hidden className="size-4" />
                {t('project.settings')}
              </DropdownMenuItem>
            )}
            {canDelete && (
              <DropdownMenuItem
                className="text-destructive-foreground"
                onSelect={() => open('delete')}
              >
                <Trash2 aria-hidden className="size-4" />
                {t('project.delete')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    },
    [canDelete, dir, router, t],
  )
  const columns = useMemo<ColumnDef<ProjectRow>[]>(
    () => [
      {
        cell: ({ row: { original: p } }) => (
          <PinButton
            className="text-foreground"
            onChange={(pinned) => setPins((all) => ({ ...all, [p.id]: pinned }))}
            pinned={p.pinned}
            projectId={p.id}
          />
        ),
        enableSorting: false,
        header: () => <span className="sr-only">{t('card.pin')}</span>,
        id: 'pin',
        meta: { className: 'tb-lead-hidden w-14 ps-2 pe-0' },
      },
      {
        accessorKey: 'name',
        cell: ({ row: { original: p } }) => (
          <Link
            data-shortcut="item"
            className="flex min-w-48 items-center gap-3 font-medium hover:underline"
            href={`/projects/${p.id}`}
          >
            <ProjectAvatar name={p.name} src={p.avatarUrl} />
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
                {faces.map((person, i, all) => (
                  <Avatar
                    className="size-7 rounded-full ring-2 ring-card"
                    id={person.id}
                    key={person.id}
                    name={person.name}
                    src={person.avatarUrl}
                    tone={[i, all.length]}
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
        meta: { className: 'max-lg:hidden' },
      },
      {
        accessorFn: (p) => (p.total ? p.done / p.total : undefined),
        cell: ({ row: { original: p } }) =>
          p.total ? (
            <span className="flex min-w-40 items-center gap-3">
              <TaskBar className="flex-1" done={p.done} mine={p.myOpen} total={p.total} />
              <span className="w-20 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                {t('projects.doneOf', { done: p.done, total: p.total })}
              </span>
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">{t('card.noTasks')}</span>
          ),
        header: t('projects.col.tasks'),
        id: 'done',
        sortUndefined: 'last',
      },
      {
        accessorKey: 'myOpen',
        cell: ({ row: { original: p } }) =>
          p.myOpen > 0 ? (
            <Link
              className="inline-flex text-xs hover:underline"
              href={`/projects/${p.id}/tasks?assignee=me`}
            >
              <MineMark>{formatNumber(p.myOpen, locale)}</MineMark>
            </Link>
          ) : null,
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
        meta: { footer: true },
        sortUndefined: 'last',
      },
      {
        cell: ({ row: { original: p } }) => <span className="flex justify-end">{menu(p)}</span>,
        enableSorting: false,
        header: () => <span className="sr-only">{t('team.col.actions')}</span>,
        id: 'actions',
        meta: { className: 'w-16' },
      },
    ],
    [locale, menu, people, t],
  )

  const withProjects = people.filter((person) =>
    projects.some((p) => p.memberIds.includes(person.id)),
  )

  const pills = (
    <>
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
    </>
  )

  return (
    <div className="tb-rise flex flex-col gap-3">
      <FilterBar
        {...filterFold.bar}
        active={active}
        hideCountOnPhone
        count={t('projects.count', { n: shown.length })}
        onClear={() => replaceQuery('')}
        onSearch={setQ}
        search={t('projects.search')}
        value={q}
      >
        {pills}
      </FilterBar>
      <DataTable
        search={{ label: t('projects.search'), onChange: setQ, value: q }}
        toolbar={
          <>
            {filterFold.toggle(active)}
            {mobileEnd}
          </>
        }
        toolbarStart={mobileStart}
        toolbarBelow={
          <>
            {mobileNote}
            {filterFold.below(pills, active, () => replaceQuery(''))}
          </>
        }
        cardList={(list) => {
          const row = (p: ProjectRow) => <ProjectTile menu={menu(p)} people={people} project={p} />
          // Pinned ones first, in the order the user arranged them (drag by the grip); then the rest.
          const order = (p: ProjectRow) => projects.findIndex((x) => x.id === p.id)
          const pins = list.filter((p) => p.pinned).sort((a, b) => order(a) - order(b))
          const rest = list.filter((p) => !p.pinned)
          return (
            <div className="mt-2 flex min-w-0 flex-col gap-6">
              {pins.length > 0 && (
                <SortablePins
                  className="flex flex-col gap-2"
                  items={pins.map((p) => ({ card: row(p), id: p.id }))}
                />
              )}
              {rest.length > 0 && (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                  {rest.map((p) => (
                    <React.Fragment key={p.id}>{row(p)}</React.Fragment>
                  ))}
                </div>
              )}
            </div>
          )
        }}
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
