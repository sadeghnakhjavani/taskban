'use client'

import type { ColumnDef } from '@tanstack/react-table'
import {
  EllipsisVertical,
  FolderPlus,
  Loader2,
  Phone,
  ShieldCheck,
  UserMinus,
  Wifi,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { setProjectMember } from '@/app/(app)/projectMemberActions'

import { MultiFilter } from '@/components/board/MultiFilter'
import { Avatar } from '@/components/shell/Avatar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { DataTable } from '@/components/ui/data-table'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FilterBar, filterPill, TogglePill, useFilterFold } from '@/components/ui/filter-bar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { toAsciiDigits } from '@/lib/i18n/digits'
import { HEARTBEAT_MS } from '@/lib/presenceTimes'
import { normalize } from '@/lib/search'
import type { Teammate, WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const ROLES = ['owner', 'workspace_member'] as const
const ROLE_TONE: Record<(typeof ROLES)[number], string> = {
  owner: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  workspace_member: 'bg-muted text-muted-foreground',
}
const SHOWN_PROJECTS = 3

const iconButton =
  'grid size-9 cursor-pointer place-items-center rounded-xl text-muted-foreground transition-colors disabled:cursor-default disabled:opacity-40'

/** "+989121234567" as people write it. */
const localMobile = (mobile: string) => mobile.replace(/^\+98/, '0')

const ProjectChip: React.FC<{ project: WorkspaceProject }> = ({ project }) => (
  <Link
    className="flex max-w-40 items-center gap-1.5 rounded-lg bg-muted py-0.5 ps-0.5 pe-2 text-xs font-medium transition-colors hover:bg-primary/10 hover:text-primary"
    href={`/projects/${project.id}`}
    title={project.name}
  >
    <ProjectAvatar
      className="size-5 rounded-md text-[0.55rem]"
      color={project.color}
      name={project.name}
      src={project.avatarUrl}
    />
    <span className="truncate" dir="auto">
      {project.name}
    </span>
  </Link>
)

/** The projects a person belongs to, as ticks; each tick adds or removes them at once. */
const AssignList: React.FC<{ person: Teammate; projects: WorkspaceProject[] }> = ({
  person,
  projects,
}) => {
  const router = useRouter()
  const [pending, start] = useTransition()
  const toggle = (project: WorkspaceProject, on: boolean) =>
    start(async () => {
      const result = await setProjectMember(project.id, person.id, on ? 'project_member' : null)
      if (result.error) return void toast.error(result.error)
      router.refresh()
    })
  return (
    <>
      {projects.map((project) => (
        <label
          key={project.id}
          className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-muted"
        >
          <input
            checked={project.memberIds.includes(person.id)}
            className="size-4 accent-primary"
            disabled={pending}
            onChange={(e) => toggle(project, e.target.checked)}
            type="checkbox"
          />
          <ProjectAvatar
            className="size-5 rounded-md text-[0.55rem]"
            color={project.color}
            name={project.name}
            src={project.avatarUrl}
          />
          <span className="truncate" dir="auto">
            {project.name}
          </span>
        </label>
      ))}
    </>
  )
}

/** The owner ticks the projects a person belongs to (a popover, on the table). */
const AssignProjects: React.FC<{ person: Teammate; projects: WorkspaceProject[] }> = ({
  person,
  projects,
}) => {
  const { t } = useI18n()
  const title = t('team.assignTitle', { name: person.name || person.mobile })
  return (
    <Popover>
      <PopoverTrigger
        aria-label={title}
        className={cn(iconButton, 'hover:bg-primary/10 hover:text-primary')}
        title={t('team.assign')}
      >
        <FolderPlus aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="flex max-h-72 w-64 flex-col gap-1 overflow-y-auto rounded-2xl p-2">
        <p className="px-2 py-1 text-xs font-bold">{title}</p>
        <AssignList person={person} projects={projects} />
      </PopoverContent>
    </Popover>
  )
}

/** A person as a phone shows them: photo, name, a call button and one ⋮ menu with the actions. */
const PersonCard: React.FC<{
  busy: null | string
  manage: boolean
  onRemove: (id: number) => void // eslint-disable-line no-unused-vars
  pending: boolean
  person: Teammate
  projects: WorkspaceProject[]
}> = ({ busy, manage, onRemove, pending, person: p, projects }) => {
  const { dir, digits, t } = useI18n()
  const [assigning, setAssigning] = useState(false)
  const who = p.name || digits(localMobile(p.mobile))
  const canAssign = manage && projects.length > 0
  const canRemove = manage && !p.you && p.role !== 'owner'
  const hasMenu = canAssign || canRemove
  return (
    <article className="flex items-center gap-3 rounded-2xl border bg-card p-3">
      <Avatar
        id={p.id}
        name={p.name}
        online={p.online}
        onlineRing="ring-card"
        src={p.avatarUrl}
      />
      <span className="min-w-0 flex-1 truncate font-semibold">
        <span dir="auto">{p.name || t('team.noName')}</span>
        {p.you && <span className="ms-2 text-xs font-medium text-primary">({t('team.you')})</span>}
        {p.online && <span className="sr-only">{t('team.online')}</span>}
      </span>
      {!p.you && (
        <a
          aria-label={t('team.call', { name: who })}
          className={cn(
            iconButton,
            'hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400',
          )}
          href={`tel:${p.mobile}`}
        >
          <Phone aria-hidden className="size-4" />
        </a>
      )}
      {hasMenu && (
        <DropdownMenu dir={dir} modal={false}>
          <DropdownMenuTrigger
            aria-label={`${t('team.col.actions')}: ${who}`}
            className={cn(iconButton, 'hover:bg-muted')}
            type="button"
          >
            {busy === `person-${p.id}` ? (
              <Loader2 aria-hidden className="size-4 animate-spin" />
            ) : (
              <EllipsisVertical aria-hidden className="size-4" />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canAssign && (
              <DropdownMenuItem onSelect={() => setAssigning(true)}>
                <FolderPlus aria-hidden className="size-4" />
                {t('team.assign')}
              </DropdownMenuItem>
            )}
            {canRemove && (
              <DropdownMenuItem
                className="text-destructive-foreground"
                disabled={pending}
                onSelect={() => onRemove(p.id)}
              >
                <UserMinus aria-hidden className="size-4" />
                {t('team.remove')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {assigning && (
        <Dialog onOpenChange={setAssigning} open>
          <DialogContent aria-describedby={undefined} className="gap-1" dir={dir}>
            <DialogTitle className="mb-2 text-base">
              {t('team.assignTitle', { name: p.name || p.mobile })}
            </DialogTitle>
            <div className="flex max-h-[60dvh] flex-col gap-1 overflow-y-auto">
              <AssignList person={p} projects={projects} />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </article>
  )
}

/** The workspace's people with their projects in it, as a sortable, filterable table. */
export const TeamTable: React.FC<{
  busy: null | string
  manage: boolean
  /** Phones: the invite button, first in the toolbar row. */
  mobileStart?: React.ReactNode
  onRemove: (id: number) => void // eslint-disable-line no-unused-vars
  pending: boolean
  people: Teammate[]
  projects: WorkspaceProject[]
}> = ({ busy, manage, mobileStart, onRemove, pending, people, projects }) => {
  const { digits, locale, t } = useI18n()
  const filterFold = useFilterFold()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [roles, setRoles] = useState<string[]>([])
  const [inProjects, setInProjects] = useState<string[]>([])
  const [onlineOnly, setOnlineOnly] = useState(false)

  // Keeps the green dots current while the page is open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh()
    }, HEARTBEAT_MS)
    return () => window.clearInterval(timer)
  }, [router])

  const projectsOf = useMemo(
    () =>
      new Map(
        people.map((p) => [p.id, projects.filter((project) => project.memberIds.includes(p.id))]),
      ),
    [people, projects],
  )

  const query = normalize(q)
  const shown = people.filter((p) => {
    // Numbers match however they are typed: Persian digits, with 0 or +98.
    const haystack = normalize(`${p.name ?? ''} ${localMobile(p.mobile)} ${p.mobile}`)
    return (
      (!query || haystack.includes(toAsciiDigits(query))) &&
      (!roles.length || (p.role !== null && roles.includes(p.role))) &&
      (!inProjects.length ||
        inProjects.some((id) => projectsOf.get(p.id)!.some((x) => String(x.id) === id))) &&
      (!onlineOnly || p.online)
    )
  })

  const columns = useMemo<ColumnDef<Teammate>[]>(
    () => [
      {
        accessorFn: (p) => p.name ?? '',
        cell: ({ row: { original: p } }) => (
          <span className="flex min-w-48 items-center gap-3">
            <Avatar
              id={p.id}
              name={p.name}
              online={p.online}
              onlineRing="ring-card"
              src={p.avatarUrl}
            />
            <span className="min-w-0 font-semibold">
              <span dir="auto">{p.name || t('team.noName')}</span>
              {p.you && (
                <span className="ms-2 text-xs font-medium text-primary">({t('team.you')})</span>
              )}
              {p.online && <span className="sr-only">{t('team.online')}</span>}
            </span>
          </span>
        ),
        header: t('team.col.person'),
        id: 'person',
        sortingFn: (a, b) => (a.original.name ?? '').localeCompare(b.original.name ?? '', locale),
      },
      {
        accessorKey: 'mobile',
        cell: ({ row: { original: p } }) => (
          <bdi className="whitespace-nowrap text-muted-foreground" dir="ltr">
            {digits(localMobile(p.mobile))}
          </bdi>
        ),
        header: t('team.col.mobile'),
      },
      {
        accessorFn: (p) => (p.role ? ROLES.indexOf(p.role) : ROLES.length),
        cell: ({ row: { original: p } }) =>
          p.role && (
            <span
              className={cn(
                'inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap',
                ROLE_TONE[p.role],
              )}
            >
              {t(`role.${p.role}`)}
            </span>
          ),
        header: t('team.col.role'),
        id: 'role',
      },
      {
        accessorFn: (p) => projectsOf.get(p.id)!.length,
        cell: ({ row: { original: p } }) => {
          const mine = projectsOf.get(p.id)!
          if (!mine.length)
            return <span className="text-xs text-muted-foreground">{t('team.noProjects')}</span>
          return (
            <span className="flex min-w-56 flex-wrap items-center gap-1">
              {mine.slice(0, SHOWN_PROJECTS).map((project) => (
                <ProjectChip key={project.id} project={project} />
              ))}
              {mine.length > SHOWN_PROJECTS && (
                <Popover>
                  <PopoverTrigger
                    aria-label={t('team.moreProjects')}
                    className="cursor-pointer rounded-lg bg-muted px-2 py-1 text-xs font-bold hover:bg-primary/10 hover:text-primary"
                    dir="ltr"
                  >
                    +{digits(String(mine.length - SHOWN_PROJECTS))}
                  </PopoverTrigger>
                  <PopoverContent className="flex w-56 flex-col items-start gap-1.5 rounded-2xl p-2">
                    {mine.slice(SHOWN_PROJECTS).map((project) => (
                      <ProjectChip key={project.id} project={project} />
                    ))}
                  </PopoverContent>
                </Popover>
              )}
            </span>
          )
        },
        header: t('team.col.projects'),
        id: 'projects',
      },
      {
        cell: ({ row: { original: p } }) => (
          <span className="flex items-center justify-end gap-1">
            {manage && projects.length > 0 && <AssignProjects person={p} projects={projects} />}
            {!p.you && (
              <a
                aria-label={t('team.call', { name: p.name || digits(localMobile(p.mobile)) })}
                className={cn(
                  iconButton,
                  'hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400',
                )}
                href={`tel:${p.mobile}`}
                title={t('team.call', { name: p.name || digits(localMobile(p.mobile)) })}
              >
                <Phone aria-hidden className="size-4" />
              </a>
            )}
            {manage && !p.you && p.role !== 'owner' ? (
              <button
                aria-label={t('team.remove')}
                className={cn(
                  iconButton,
                  'hover:bg-destructive/10 hover:text-destructive-foreground',
                )}
                disabled={pending}
                onClick={() => onRemove(p.id)}
                title={t('team.remove')}
                type="button"
              >
                {busy === `person-${p.id}` ? (
                  <Loader2 aria-hidden className="size-4 animate-spin" />
                ) : (
                  <UserMinus aria-hidden className="size-4" />
                )}
              </button>
            ) : (
              // Holds the column's width, so the call icons line up.
              manage && <span aria-hidden className="size-9" />
            )}
          </span>
        ),
        enableSorting: false,
        header: () => <span className="block text-end">{t('team.col.actions')}</span>,
        id: 'actions',
        meta: { className: 'w-40' },
      },
    ],
    [busy, digits, locale, manage, onRemove, pending, projects, projectsOf, t],
  )

  const pills = (
    <>
      <MultiFilter
        allIcon={<ShieldCheck aria-hidden className="size-4" />}
        allLabel={t('team.role.all')}
        className={filterPill}
        label={t('team.col.role')}
        onChange={setRoles}
        options={ROLES.map((r) => ({ label: t(`role.${r}`), value: r }))}
        value={roles}
      />
      <MultiFilter
        allLabel={t('team.project.all')}
        className={filterPill}
        label={t('team.col.projects')}
        onChange={setInProjects}
        options={projects.map((p) => ({
          icon: (
            <ProjectAvatar
              className="size-5 rounded-md text-[0.55rem]"
              color={p.color}
              name={p.name}
              src={p.avatarUrl}
            />
          ),
          label: p.name,
          value: String(p.id),
        }))}
        value={inProjects}
      />
      <TogglePill on={onlineOnly} onChange={setOnlineOnly}>
        <Wifi aria-hidden className="size-4" />
        {t('team.onlineOnly')}
      </TogglePill>
    </>
  )

  return (
    <div className="tb-rise flex flex-col gap-3">
      <FilterBar
        {...filterFold.bar}
        active={Boolean(q || roles.length || inProjects.length || onlineOnly)}
        count={t('team.count', { n: shown.length })}
        onClear={() => {
          setQ('')
          setRoles([])
          setInProjects([])
          setOnlineOnly(false)
        }}
        onSearch={setQ}
        search={t('team.search')}
        value={q}
      >
        {pills}
      </FilterBar>
      <DataTable
        card={(p) => (
          <PersonCard
            busy={busy}
            manage={manage}
            onRemove={onRemove}
            pending={pending}
            person={p}
            projects={projects}
          />
        )}
        toolbarStart={mobileStart}
        toolbar={filterFold.toggle(Boolean(q || roles.length || inProjects.length || onlineOnly))}
        toolbarBelow={filterFold.below(
          pills,
          Boolean(q || roles.length || inProjects.length || onlineOnly),
          () => {
            setQ('')
            setRoles([])
            setInProjects([])
            setOnlineOnly(false)
          },
        )}
        columns={columns}
        data={shown}
        empty={t('team.noMatch')}
        getRowId={(p) => String(p.id)}
        label={t('nav.team')}
      />
    </div>
  )
}
