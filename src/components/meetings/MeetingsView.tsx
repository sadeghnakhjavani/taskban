'use client'

import { CalendarDays, Clock, FolderKanban, Plus, Trash2, UserCheck } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { ColumnDef } from '@tanstack/react-table'

import { formatTime } from '@/components/board/DuePicker'
import { prepareOccurrence } from '@/app/(app)/seriesActions'
import { type CalItem, MonthView } from '@/components/calendar/CalendarViews'
import type { PlannedRow } from '@/lib/series'
import {
  EmptyTrashButton,
  TrashButton,
  TrashRowActions,
} from '@/components/shell/PersonalTrashControls'
import { PERSONAL_TRASH_DAYS } from '@/lib/personalTrash'
import { ShareMeeting } from './ShareMeeting'
import { InfoBadge, ProjectFoot } from '@/components/shell/CardBadges'
import { PageHeader } from '@/components/shell/Page'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { MultiFilter } from '@/components/board/MultiFilter'
import { DataTable } from '@/components/ui/data-table'
import { FilterBar, filterPill, TogglePill, useFilterFold } from '@/components/ui/filter-bar'
import { normalize } from '@/lib/search'
import { replaceQuery } from '@/lib/taskFilters'
import { Avatar } from '@/components/shell/Avatar'
import type { Person } from '@/components/shell/PeoplePicker'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/i18n/messages'
import { meetingPhase, type MeetingRow } from '@/lib/meetingTypes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { MeetingDialog, type MeetingProject } from './MeetingDialog'

type View = 'calendar' | 'past' | 'upcoming'

/** "10:00 – 11:00" in the viewer's clock. */
export const useTimeRange = () => {
  const { locale } = useI18n()
  return (m: Pick<MeetingRow, 'end' | 'start'>) => {
    const at = (iso: string) => {
      const d = new Date(iso)
      return formatTime(d.getHours() * 60 + d.getMinutes(), locale)
    }
    return m.end ? `${at(m.start)} – ${at(m.end)}` : at(m.start)
  }
}

/** A meeting's state as a small badge; "in progress" pulses. */
export const PhaseBadge: React.FC<{ meeting: MeetingRow; now: number }> = ({ meeting, now }) => {
  const { t } = useI18n()
  const phase = meetingPhase(meeting, now)
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-semibold',
        phase === 'live' && 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        phase === 'upcoming' && 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
        phase === 'done' && 'bg-muted text-muted-foreground',
      )}
    >
      {phase === 'live' && <span className="tb-online size-1.5 rounded-full bg-emerald-500" />}
      {t(`meetings.status.${phase}`)}
    </span>
  )
}

/** One line of the table: a meeting, or a session of a repeating one not created yet. */
type Line = {
  key: string
  meeting?: MeetingRow
  planned?: PlannedRow
  project: null | number
  start: string
  title: string
}

/**
 * The workspace's meetings as a table (upcoming or past, searchable and sortable), or a month
 * calendar. Drawn in the browser only, because "now" follows the viewer's clock.
 */
export const MeetingsView: React.FC<{
  meId: number
  meetings: MeetingRow[]
  people: Person[]
  /** Sessions of repeating meetings not created yet; opening one prepares it. */
  planned?: PlannedRow[]
  projects: MeetingProject[]
  workspaceId: number
  /** Meetings the user may trash and share by link (creator or workspace owner): id → public token. */
  manageable: Record<number, null | string>
  trash: boolean
  trashCount: number
  workspaceName: string
}> = (props) => {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  const { dir, locale, t } = useI18n()
  const filterFold = useFilterFold()
  const { trash } = props
  const [view, setView] = useState<View>('upcoming')
  const [creating, setCreating] = useState<null | { start?: string }>(null)
  const { meetings, people, projects } = props
  // The filters live in the address, like the projects list.
  const [params, setParams] = useState(() => new URLSearchParams())
  useEffect(() => setParams(new URLSearchParams(window.location.search)), [])
  const write = (key: string, values: string[]) => {
    const next = new URLSearchParams(window.location.search)
    next.delete(key)
    for (const value of values) next.append(key, value)
    replaceQuery(next.toString())
    setParams(next)
  }
  const q = params.get('q') ?? ''
  const projectIds = params.getAll('project')
  const attending = params.get('mine') === '1'
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const projectName = (id: null | number) => projects.find((p) => p.id === id)?.name ?? null
  const range = useTimeRange()
  const router = useRouter()
  const prepare = async (p: PlannedRow) => {
    const result = await prepareOccurrence(p.seriesId, p.at)
    if (result.error || !result.id) return void toast.error(result.error ?? t('common.error'))
    router.push(`/meetings/${result.id}`)
  }
  const date = useMemo(
    () => new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }),
    [locale],
  )
  const digits = (n: number) => formatNumber(n, locale)
  const muted = 'text-xs whitespace-nowrap text-muted-foreground'

  const ts = (now ?? new Date()).getTime()
  const upcoming = meetings.filter((m) => meetingPhase(m, ts) !== 'done')
  const past = meetings.filter((m) => meetingPhase(m, ts) === 'done')

  const columns = useMemo<ColumnDef<Line>[]>(
    () => [
      {
        accessorKey: 'title',
        cell: ({ row: { original: l } }) =>
          l.meeting ? (
            <Link
              className="flex min-w-48 items-center gap-2 font-bold hover:text-primary"
              data-shortcut="item"
              href={`/meetings/${l.meeting.id}`}
            >
              <span className="[overflow-wrap:anywhere]" dir={dir}>
                {l.title}
              </span>
            </Link>
          ) : (
            <button
              className="flex min-w-48 cursor-pointer items-center gap-2 text-start font-bold opacity-70 hover:text-primary"
              data-shortcut="item"
              onClick={() => void prepare(l.planned!)}
              type="button"
            >
              <span className="[overflow-wrap:anywhere]" dir={dir}>
                {l.title}
              </span>
            </button>
          ),
        header: t('meetings.col.title'),
        sortingFn: (a, b) => a.original.title.localeCompare(b.original.title, locale),
      },
      {
        accessorFn: (l) => Date.parse(l.start),
        cell: ({ row: { original: l } }) => (
          <span className="flex flex-col gap-0.5 whitespace-nowrap">
            <span className="text-sm font-semibold">{date.format(new Date(l.start))}</span>
            <span className={cn(muted, 'tabular-nums')}>{l.meeting ? range(l.meeting) : ''}</span>
          </span>
        ),
        header: t('meetings.col.when'),
        id: 'start',
      },
      {
        accessorFn: (l) =>
          l.meeting ? ['live', 'upcoming', 'done'].indexOf(meetingPhase(l.meeting, ts)) : 1,
        cell: ({ row: { original: l } }) =>
          l.meeting ? (
            <PhaseBadge meeting={l.meeting} now={ts} />
          ) : (
            <span className="inline-flex h-6 items-center rounded-full bg-muted px-2 text-xs font-semibold text-muted-foreground">
              {t('repeat.series.planned')}
            </span>
          ),
        header: t('meetings.col.status'),
        id: 'status',
      },
      {
        accessorFn: (l) => projectName(l.project) ?? '',
        cell: ({ row: { original: l } }) => {
          const name = projectName(l.project)
          return name ? (
            <span className="inline-flex items-center gap-1.5 text-sm">
              <FolderKanban aria-hidden className="size-3.5 text-muted-foreground" />
              <span dir="auto">{name}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          )
        },
        header: t('meetings.col.project'),
        id: 'project',
      },
      {
        accessorFn: (l) => l.meeting?.attendees.length ?? 0,
        cell: ({ row: { original: l } }) => {
          const list = l.meeting?.attendees ?? []
          const faces = list.slice(0, 4)
          const more = list.length - faces.length
          return (
            <span className="flex items-center gap-2">
              <span className="flex [&>*+*]:-ms-1.5">
                {faces.map(({ user }) => {
                  const p = peopleById.get(user)
                  return (
                    <Avatar
                      className="size-7 rounded-full ring-2 ring-card"
                      id={user}
                      key={user}
                      name={p?.name ?? p?.display ?? null}
                      src={p?.avatarUrl ?? null}
                    />
                  )
                })}
              </span>
              {more > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                  +{digits(more)}
                </span>
              )}
            </span>
          )
        },
        header: t('meetings.col.attendees'),
        id: 'attendees',
      },
      {
        accessorFn: (l) => l.meeting?.location ?? '',
        cell: ({ row: { original: l } }) => (
          <span className="block max-w-48 truncate text-sm" dir="auto" title={l.meeting?.location}>
            {l.meeting?.location || <span className="text-muted-foreground">—</span>}
          </span>
        ),
        header: t('meetings.col.location'),
        id: 'location',
      },
      {
        accessorFn: (l) => l.meeting?.actionItems.filter((a) => a.done).length ?? 0,
        cell: ({ row: { original: l } }) => {
          const m = l.meeting
          if (!m) return null
          const done = m.actionItems.filter((a) => a.done).length
          return (
            <span className="flex items-center gap-2 whitespace-nowrap text-xs text-muted-foreground">
              {m.actionItems.length > 0 && (
                <span className="tabular-nums">
                  {digits(done)}/{digits(m.actionItems.length)}
                </span>
              )}
              {m.minutes.trim() && (
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                  {t('meetings.hasMinutes')}
                </span>
              )}
            </span>
          )
        },
        header: t('meetings.col.actions'),
        id: 'progress',
      },
      ...(trash
        ? []
        : ([
            {
              accessorFn: (l) => (l.meeting && props.manageable[l.meeting.id] ? 1 : 0),
              cell: ({ row: { original: l } }) =>
                l.meeting && props.manageable[l.meeting.id] !== undefined ? (
                  <ShareMeeting
                    canShare
                    compact
                    copyPrefix="/m/"
                    meetingId={l.meeting.id}
                    meetingTitle={l.meeting.title}
                    token={props.manageable[l.meeting.id] ?? null}
                  />
                ) : null,
              header: t('list.col.publicLink'),
              id: 'publicLink',
            },
          ] satisfies ColumnDef<Line>[])),
      {
        cell: ({ row: { original: l } }) => {
          const m = l.meeting
          if (!m || props.manageable[m.id] === undefined) return null
          return (
            <span className="flex items-center justify-end gap-1">
              {trash ? (
                <TrashRowActions id={m.id} kind="meetings" />
              ) : (
                <>
                  <TrashButton id={m.id} kind="meetings" />
                </>
              )}
            </span>
          )
        },
        enableSorting: false,
        header: () => <span className="sr-only">{t('team.col.actions')}</span>,
        id: 'controls',
        meta: { className: 'w-28' },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [date, locale, peopleById, projects, range, t, trash, ts],
  )

  /** A line as a phone shows it: title and actions, date and time as badges, people, the project last. */
  const lineCard = (l: Line) => {
    const m = l.meeting
    const project = projects.find((p) => p.id === l.project)
    const faces = (m?.attendees ?? []).slice(0, 4)
    const more = (m?.attendees.length ?? 0) - faces.length
    const manage = m && props.manageable[m.id] !== undefined
    return (
      <article className="relative isolate flex flex-col gap-3 rounded-2xl border bg-card p-4 transition-colors has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring">
        <div className="flex items-start gap-2">
          {m ? (
            <Link
              className="min-w-0 flex-1 font-bold outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 hover:text-primary"
              dir="auto"
              href={`/meetings/${m.id}`}
            >
              {l.title}
            </Link>
          ) : (
            <button
              className="min-w-0 flex-1 cursor-pointer text-start font-bold opacity-70 outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 hover:text-primary"
              dir="auto"
              onClick={() => void prepare(l.planned!)}
              type="button"
            >
              {l.title}
            </button>
          )}
          {m && manage && (
            <span className="relative z-10 -my-1 -me-1.5 flex items-center">
              {trash ? (
                <TrashRowActions id={m.id} kind="meetings" />
              ) : (
                <>
                  <ShareMeeting
                    canShare
                    compact
                    meetingId={m.id}
                    meetingTitle={m.title}
                    token={props.manageable[m.id] ?? null}
                  />
                  <TrashButton id={m.id} kind="meetings" />
                </>
              )}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <InfoBadge icon={<CalendarDays aria-hidden />}>{date.format(new Date(l.start))}</InfoBadge>
          {m && (
            <InfoBadge icon={<Clock aria-hidden />}>
              <span dir="ltr">{range(m)}</span>
            </InfoBadge>
          )}
        </div>
        {faces.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="flex [&>*+*]:-ms-1.5">
              {faces.map(({ user }) => {
                const p = peopleById.get(user)
                return (
                  <Avatar
                    className="size-6 rounded-full ring-2 ring-card"
                    id={user}
                    key={user}
                    name={p?.name ?? p?.display ?? null}
                    src={p?.avatarUrl ?? null}
                  />
                )
              })}
            </span>
            {more > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                +{digits(more)}
              </span>
            )}
          </div>
        )}
        {project && <ProjectFoot project={project} />}
      </article>
    )
  }

  if (!now) return <div aria-busy className="h-96 animate-pulse rounded-2xl border bg-card" />

  const toItem = (m: MeetingRow): CalItem => ({
    end: m.end,
    href: `/meetings/${m.id}`,
    key: `m${m.id}`,
    kind: 'meeting',
    start: m.start,
    sub: projectName(m.project),
    title: m.title,
  })
  const plannedItems: CalItem[] = (props.planned ?? []).map((p) => ({
    key: `p${p.seriesId}@${p.at}`,
    kind: 'meeting',
    onOpen: () => void prepare(p),
    planned: true,
    start: p.at,
    sub: projectName(p.project) ?? t('repeat.series.planned'),
    title: p.title,
  }))

  const lines: Line[] = [
    ...(trash ? meetings : view === 'past' ? past : upcoming).map((m) => ({
      key: `m${m.id}`,
      meeting: m,
      project: m.project,
      start: m.start,
      title: m.title,
    })),
    ...(view === 'upcoming' && !trash
      ? (props.planned ?? []).map((p) => ({
          key: `p${p.seriesId}@${p.at}`,
          planned: p,
          project: p.project,
          start: p.at,
          title: p.title,
        }))
      : []),
  ]
  const query = normalize(q)
  const shown = lines.filter(
    (l) =>
      (!query || normalize(l.title).includes(query)) &&
      (!projectIds.length || projectIds.includes(String(l.project))) &&
      (!attending || l.meeting?.attendees.some((a) => a.user === props.meId)),
  )
  const active = Boolean(q || projectIds.length || attending)

  const viewSwitch = (
    <div className="flex h-9 items-center gap-0.5 rounded-full border bg-card p-0.5" role="group">
      {(['upcoming', 'past', 'calendar'] as const).map((value) => (
        <button
          aria-pressed={view === value}
          className={cn(
            'h-full cursor-pointer rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors',
            view === value && 'bg-primary/10 text-primary',
          )}
          data-shortcut="view"
          key={value}
          onClick={() => setView(value)}
          type="button"
        >
          {t(`meetings.view.${value}`)}
          {value !== 'calendar' && (
            <span className="ms-1.5 text-xs opacity-70">
              {digits((value === 'upcoming' ? upcoming : past).length)}
            </span>
          )}
        </button>
      ))}
    </div>
  )

  const mobileNew = (
    <Button
      className="h-9 rounded-xl px-4 shadow-md shadow-primary/20"
      onClick={() => setCreating({})}
      type="button"
    >
      <Plus aria-hidden className="size-4" />
      {t('meetings.new')}
    </Button>
  )
  const trashLink = (
    <Link
      aria-label={t('list.trash')}
      aria-pressed={trash}
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl border bg-card transition-colors hover:bg-muted sm:hidden',
        trash && 'border-primary/40 bg-primary/10 text-primary',
      )}
      href={trash ? '/meetings' : '/meetings?view=trash'}
      title={t('list.trash')}
    >
      <Trash2 aria-hidden className="size-4" />
    </Link>
  )

  const pills = (
    <>
      {trash ? (
        <>
          <span
            className={cn(
              filterPill,
              'cursor-default border-transparent bg-transparent text-muted-foreground',
            )}
          >
            {t('list.trash.note', { n: digits(PERSONAL_TRASH_DAYS) })}
          </span>
          {meetings.length > 0 && (
            <EmptyTrashButton kind="meetings" workspaceId={props.workspaceId} />
          )}
        </>
      ) : (
        viewSwitch
      )}
      <MultiFilter
        allIcon={<FolderKanban aria-hidden className="size-4" />}
        allLabel={t('meetings.filter.projects')}
        className={filterPill}
        label={t('meetings.col.project')}
        onChange={(v) => write('project', v)}
        options={projects.map((p) => ({
          icon: (
            <ProjectAvatar
              className="size-5 rounded-md text-[0.55rem]"
              color={p.color ?? null}
              name={p.name}
              src={p.avatarUrl}
            />
          ),
          label: p.name,
          value: String(p.id),
        }))}
        value={projectIds}
      />
      <TogglePill on={attending} onChange={(on) => write('mine', on ? ['1'] : [])}>
        <UserCheck aria-hidden className="size-4" />
        {t('meetings.filter.mine')}
      </TogglePill>
    </>
  )

  return (
    <>
      {/* Phones: no title; the new button, sort, filters and the trash sit in the toolbar row (as on whiteboards). */}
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
                href={trash ? '/meetings' : '/meetings?view=trash'}
                title={t('list.trash')}
              >
                <Trash2 aria-hidden className="size-4" />
                <span className="hidden sm:inline">{t('list.trash')}</span>
                {props.trashCount > 0 && (
                  <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
                    {digits(props.trashCount)}
                  </span>
                )}
              </Link>
            </Button>
            <Button
              className="h-11 rounded-xl px-4 shadow-md shadow-primary/20"
              data-shortcut="new"
              onClick={() => setCreating({})}
              type="button"
            >
              <Plus aria-hidden className="size-4" />
              {t('meetings.new')}
            </Button>
          </div>
        }
        className="max-sm:hidden"
        subtitle={props.workspaceName}
        title={t('nav.meetings')}
      />
      <section className="tb-rise flex flex-col gap-3">
        {view === 'calendar' && !trash ? (
          <div className="tb-page" key="calendar">
            <div className="mb-3 flex items-center justify-between gap-2 sm:hidden">
              {mobileNew}
              {trashLink}
            </div>
            <MonthView
              controls={viewSwitch}
              items={[...meetings.map(toItem), ...plannedItems]}
              now={now}
              onDay={(day) => {
                const start = new Date(day)
                start.setHours(10, 0, 0, 0)
                setCreating({ start: start.toISOString() })
              }}
            />
          </div>
        ) : (
          <>
            <FilterBar
              {...filterFold.bar}
              active={active}
              count={t('meetings.count', { n: digits(shown.length) })}
              onClear={() => {
                const next = new URLSearchParams(window.location.search)
                for (const key of ['q', 'project', 'mine']) next.delete(key)
                replaceQuery(next.toString())
                setParams(next)
              }}
              onSearch={(value) => write('q', value ? [value] : [])}
              search={t('meetings.search')}
              value={q}
            >
              {pills}
            </FilterBar>
            <DataTable
              toolbar={
                <>
                  {filterFold.toggle(active)}
                  {trashLink}
                </>
              }
              toolbarStart={mobileNew}
              toolbarBelow={filterFold.below(pills, active, () => {
                const next = new URLSearchParams(window.location.search)
                for (const key of ['q', 'project', 'mine']) next.delete(key)
                replaceQuery(next.toString())
                setParams(next)
              })}
              card={lineCard}
              columns={columns}
              data={shown}
              empty={t(
                lines.length
                  ? 'mindmaps.noResults'
                  : trash
                    ? 'list.trash.empty'
                    : view === 'upcoming'
                      ? 'meetings.empty.upcoming'
                      : 'meetings.empty.past',
              )}
              getRowId={(l) => l.key}
              initialSorting={[{ desc: view === 'past' || trash, id: 'start' }]}
              key={view}
              label={t('nav.meetings')}
            />
          </>
        )}
      </section>

      {creating && (
        <MeetingDialog
          initialStart={creating.start}
          meId={props.meId}
          onClose={() => setCreating(null)}
          people={people}
          projects={projects}
          workspaceId={props.workspaceId}
        />
      )}
    </>
  )
}
