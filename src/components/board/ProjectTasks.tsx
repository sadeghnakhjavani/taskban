'use client'

import {
  CalendarClock,
  CalendarRange,
  Circle,
  CircleCheck,
  CircleDashed,
  FilterX,
  ImageIcon,
  ImageOff,
  CircleDot,
  Flag,
  ListChecks,
  Paperclip,
  Send,
  Tag,
  UserRoundCheck,
  UserRoundX,
  Stamp,
  Trash2,
  X,
  Users,
} from 'lucide-react'
import type { ColumnDef, SortingState } from '@tanstack/react-table'
import { useSearchParams } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { DataTable } from '@/components/ui/data-table'
import {
  FilterBar,
  filterPill,
  filterPillOn,
  FilterToggle,
  TogglePill,
} from '@/components/ui/filter-bar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { timeAgo } from '@/lib/i18n/relative'
import { dayStart } from '@/lib/report'
import { normalize } from '@/lib/search'
import {
  DUES,
  type Filters,
  INITIAL,
  parseTaskFilters,
  replaceQuery,
  taskQuery,
} from '@/lib/taskFilters'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { type BoardTask, CardFace } from './Board'
import { useShowCovers } from './boardPrefs'
import type { BoardLabel, BoardMember } from './CardDialog'
import { CardLauncher } from './CardLauncher'
import {
  EmptyTaskTrashButton,
  TrashedTaskDialog,
  TrashLeft,
  TrashRowActions,
} from './TaskTrashControls'
import { TrashNote } from '@/components/shell/PersonalTrashControls'
import { TaskTick, useTaskTick } from './TaskTick'
import { dueLabel, startOfDay } from './DuePicker'
import { type DueRange, DueRangePicker, rangeLabel } from './DueRangePicker'
import { ProjectIcon } from './entityIcons'
import { MultiFilter } from './MultiFilter'
import { type Priority, PRIORITIES, PRIORITY_FLAG, PRIORITY_LABEL, PRIORITY_RANK } from './priority'
import { PriorityFlag } from './PriorityBadge'
import { STATUS_COLOR, STATUS_LABEL, STATUSES as BOARD_STATUSES, type TaskStatus } from './status'

export type { Priority }

export type ProjectTask = {
  approvals: number[]
  approved: boolean
  approvers: number[]
  assignees: number[]
  completedAt: null | string
  completedBy: null | number
  attachments: number
  checklist: { done: number; total: number }
  completed: boolean
  /** Address of the cover image, if the card has one. */
  cover: null | string
  createdAt: string
  /** Who made the card (for "assigned by me"). */
  createdBy: null | number
  /** Cards that must finish first (Gantt arrows). */
  dependsOn: number[]
  dueDate: null | string
  id: number
  labels: number[]
  priority: Priority
  project: number
  /** Description and checklist items as plain text, for search. */
  searchText: string
  /** When work starts (the card's creation unless someone picked another day). */
  startDate: string
  status: TaskStatus
  title: string
  /** In the trash list: when it went there, and whether the viewer may restore or delete it. */
  trashedAt?: null | string
  canManage?: boolean
  updatedAt: string
}

export type ProjectTaskProject = {
  avatarUrl?: null | string
  color: null | string
  id: number
  name: string
}

/** What the list needs, for one project or for all of them (see `loadTaskRows`). */
export type ProjectTaskData = {
  labels: BoardLabel[]
  meId: number
  members: BoardMember[]
  projects: ProjectTaskProject[]
  tasks: ProjectTask[]
}

/** No filter at all (what "clear filters" goes back to; the sort stays). */
const NONE: Filters = { ...INITIAL, status: [] }

const sameSet = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((x) => b.includes(x))
    : a === b

/** Labels are per project; across projects the filter goes by name ("Bug" in any project). */
const labelKey = (name: string) => name.trim().toLocaleLowerCase()

const listColor = (color: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'
const DAY = 24 * 3600 * 1000
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

const NO_DRAFTS = new Set<number>()

/** A task as a phone shows it: the very same card as on the board (`CardFace`), tick included. */
const ListCard: React.FC<{
  across: boolean
  labels: Map<number, BoardLabel>
  members: Map<number, BoardMember>
  onOpen: () => void
  onTick: (completed: boolean) => void // eslint-disable-line no-unused-vars
  project?: ProjectTaskProject
  task: ProjectTask
  trash?: boolean
}> = ({ across, labels, members, onOpen, onTick, project, task, trash }) => {
  const { dir } = useI18n()
  const canTick = !trash && (task.completed || task.assignees.length > 0)
  const { done, toggle } = useTaskTick({
    canTick,
    completed: task.completed,
    onChange: onTick,
    taskId: task.id,
  })
  const face: BoardTask = { ...task, archived: false, completed: done, order: '', repeats: false }
  return (
    <div
      className="cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === 'Enter') onOpen()
      }}
      tabIndex={0}
    >
      <CardFace
        canTick={canTick}
        footer={
          trash ? (
            // In the trash: how long it stays, then restore / delete for good at the end.
            <span className="flex items-center gap-2 ps-6">
              <span
                className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground"
                dir={dir}
              >
                {across && project ? `${project.name} · ` : ''}
                <TrashLeft trashedAt={task.trashedAt} />
              </span>
              <TrashRowActions task={task} />
            </span>
          ) : across && project ? (
            <span
              className="flex items-center gap-2 ps-6 text-xs font-medium text-muted-foreground"
              title={project.name}
            >
              <ProjectAvatar
                className="size-5 rounded-md text-[0.55rem]"
                color={project.color}
                name={project.name}
                src={project.avatarUrl}
              />
              <span className="truncate" dir={dir}>
                {project.name}
              </span>
            </span>
          ) : undefined
        }
        lookup={{ drafts: NO_DRAFTS, labels, members, projectId: project?.id }}
        onToggle={() => void toggle()}
        task={face}
      />
    </div>
  )
}

/** A filter that arrived with a link: shown so the list explains itself, and removable. */
const RemovablePill: React.FC<{ children: React.ReactNode; onRemove: () => void }> = ({
  children,
  onRemove,
}) => (
  <button className={cn(filterPill, filterPillOn)} onClick={onRemove} type="button">
    {children}
    <X aria-hidden className="size-3.5" />
  </button>
)

const FilterSelect: React.FC<{
  children: React.ReactNode
  label: string
  onChange: (value: string) => void // eslint-disable-line no-unused-vars
  value: string
}> = ({ children, label, onChange, value }) => {
  const { dir } = useI18n()
  return (
    <Select dir={dir} onValueChange={onChange} value={value}>
      <SelectTrigger
        aria-label={label}
        className={cn('mb-0 shadow-none', filterPill, value !== 'all' && filterPillOn)}
        title={label}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  )
}

/**
 * Cards as one list, with a search and filters for status, assignee, column (or project, across
 * projects), label, priority and due date. A row opens the card's form right here. Used by a
 * project's Tasks tab (`scope="project"`) and by /tasks for every project (`scope="all"`). Which
 * cards arrive depends on the viewer's role (see `loadTaskRows`).
 */
export const ProjectTasks: React.FC<
  ProjectTaskData & {
    /** Phones, the Tasks page: the new-task button leading the toolbar row, and the trash switch ending it. */
    phoneNew?: React.ReactNode
    phoneTrash?: React.ReactNode
    scope: 'all' | 'project'
    /** The cards in the trash: same list, opened to restore or delete them for good. */
    trash?: boolean
  }
> = ({ labels, meId, members, phoneNew, phoneTrash, projects, scope, tasks, trash = false }) => {
  const { dir, locale, t } = useI18n()
  const across = scope === 'all'
  const params = useSearchParams()
  // The trash shows open and done cards alike unless a status is picked (the list: open ones).
  const read = (query: URLSearchParams | ReturnType<typeof useSearchParams>) => {
    const f = parseTaskFilters(query)
    return trash && !query.get('status') ? { ...f, status: [] } : f
  }
  const filters = useMemo(() => read(params), [params]) // eslint-disable-line react-hooks/exhaustive-deps
  const setFilters = (next: (current: Filters) => Filters) => {
    const f = next(read(new URLSearchParams(window.location.search)))
    const query = new URLSearchParams(taskQuery(f))
    // "Open" is the list's default and left out of the address; in the trash it must be said.
    if (trash && f.status.length === 1 && f.status[0] === 'open') query.set('status', 'open')
    // The Tasks page's trash is `?view=trash`: the filters keep it.
    const view = new URLSearchParams(window.location.search).get('view')
    if (view) query.set('view', view)
    replaceQuery(query.toString())
  }
  const [ranging, setRanging] = useState(false)
  const [openId, setOpenId] = useState<null | number>(null)
  // Ticks done here show at once (and count for the status filter) until fresh data arrives.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [showCovers, setShowCovers] = useShowCovers()
  const [ticks, setTicks] = useState<Record<number, boolean>>({})
  useEffect(() => setTicks({}), [tasks])
  const all = useMemo(
    () => tasks.map((task) => (task.id in ticks ? { ...task, completed: ticks[task.id]! } : task)),
    [tasks, ticks],
  )
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }))

  const lookup = useMemo(
    () => ({
      labels: new Map(labels.map((l) => [l.id, l])),
      members: new Map(members.map((m) => [m.id, m])),
      projects: new Map(projects.map((p) => [p.id, p])),
    }),
    [labels, members, projects],
  )
  // One filter option per label name (several projects may each have a "Bug").
  const labelOptions = useMemo(() => {
    const seen = new Map<string, BoardLabel>()
    for (const l of labels) if (!seen.has(labelKey(l.name))) seen.set(labelKey(l.name), l)
    return [...seen.entries()]
  }, [labels])

  const shown = useMemo(() => {
    const now = new Date()
    const q = normalize(filters.q)
    const result = all.filter((task) => {
      if (q && !normalize(`${task.title} ${task.searchText}`).includes(q)) return false
      if (filters.status.length && !filters.status.includes(task.completed ? 'done' : 'open'))
        return false
      if (
        filters.done &&
        !(
          task.completed &&
          task.completedAt &&
          Date.parse(task.completedAt) >= dayStart(now.getTime()) - (filters.done - 1) * DAY
        )
      )
        return false
      if (filters.approval) {
        if (task.status !== 'done') return false
        if (filters.approval === 'pending' && task.approved) return false
        if (
          filters.approval === 'mine' &&
          (!task.approvers.includes(meId) || task.approvals.includes(meId))
        )
          return false
      }
      if (
        filters.assignee.length &&
        !filters.assignee.some((a) => {
          if (a === 'me') return task.assignees.includes(meId)
          if (a === 'mine') return task.assignees.includes(meId) || task.completedBy === meId
          if (a === 'none') return !task.assignees.length
          if (a === 'byMe')
            return task.createdBy === meId && task.assignees.some((id) => id !== meId)
          return task.assignees.includes(Number(a))
        })
      )
        return false
      if (filters.stage.length && !filters.stage.includes(task.status)) return false
      if (filters.project.length && !filters.project.includes(String(task.project))) return false
      if (
        filters.label.length &&
        !task.labels.some((id) => {
          const l = lookup.labels.get(id)
          return l && filters.label.includes(labelKey(l.name))
        })
      )
        return false
      if (filters.priority.length && !filters.priority.includes(task.priority)) return false
      // The dashboard's list: my late cards, and done ones waiting for my tick (dated or not).
      if (filters.due === 'followup') {
        const late =
          !task.completed &&
          !!task.dueDate &&
          new Date(task.dueDate) < now &&
          task.assignees.includes(meId)
        const toApprove =
          task.status === 'done' && task.approvers.includes(meId) && !task.approvals.includes(meId)
        if (!late && !toApprove) return false
      } else if (filters.due !== 'all') {
        const due = task.dueDate ? new Date(task.dueDate) : null
        if (filters.due === 'none') return !due
        if (!due) return false
        if (filters.due === 'overdue') return !task.completed && due < now
        if (filters.due === 'today') return sameDay(due, now)
        if (filters.due === 'tomorrow') return sameDay(due, new Date(now.getTime() + DAY))
        // The report's «needs attention»: late, or due within the next seven days.
        if (filters.due === 'attention')
          return !task.completed && due.getTime() < dayStart(now.getTime()) + 8 * DAY
        if (filters.due === 'week') return due >= now && due.getTime() <= now.getTime() + 7 * DAY
        if (filters.due === 'range' && filters.range) {
          // Whole days: from the start of the first to the end of the last.
          const end = new Date(filters.range.to)
          end.setHours(23, 59, 59, 999)
          return due >= startOfDay(filters.range.from) && due <= end
        }
      }
      return true
    })
    // The order the table starts from (and keeps for ties): open first, then the nearest due date.
    const dueTime = (task: ProjectTask) =>
      task.dueDate ? Date.parse(task.dueDate) : Number.MAX_SAFE_INTEGER
    return result.sort(
      (a, b) => Number(a.completed) - Number(b.completed) || dueTime(a) - dueTime(b),
    )
  }, [all, filters, lookup, meId])

  // The open/done switch and the sort are not "filters" to clear.
  const filtered = Object.entries(filters).some(
    ([key, value]) =>
      key !== 'sort' && key !== 'status' && !sameSet(value, NONE[key as keyof Filters]),
  )
  const sorting: SortingState = filters.sort ? [filters.sort] : []
  const status = filters.status.length === 1 ? filters.status[0]! : 'any'

  const columns = useMemo<ColumnDef<ProjectTask>[]>(() => {
    const when = (iso: string) => (
      <time
        className="text-xs whitespace-nowrap text-muted-foreground"
        dateTime={iso}
        suppressHydrationWarning
      >
        {t('card.lastDoneAgo', { time: timeAgo(iso, locale) })}
      </time>
    )
    const none = <span className="text-muted-foreground">—</span>
    return [
      {
        cell: ({ row: { original: task } }) => (
          <TaskTick
            canTick={!trash && (task.completed || task.assignees.length > 0)}
            completed={task.completed}
            onChange={(completed) => setTicks((all) => ({ ...all, [task.id]: completed }))}
            taskId={task.id}
          />
        ),
        enableSorting: false,
        header: () => <span className="sr-only">{t('ptasks.status')}</span>,
        id: 'tick',
        meta: { className: 'w-12 ps-2 pe-0' },
      },
      {
        accessorKey: 'title',
        cell: ({ row: { original: task } }) => {
          const taskLabels = task.labels
            .map((id) => lookup.labels.get(id))
            .filter((l): l is BoardLabel => Boolean(l))
          return (
            <span className="flex min-w-60 items-center gap-3">
              {showCovers && task.cover && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt=""
                  className="h-10 w-16 shrink-0 cursor-pointer rounded-lg bg-muted/60 object-contain object-center"
                  loading="lazy"
                  onClick={() => setOpenId(task.id)}
                  src={task.cover}
                />
              )}
              <span className="flex min-w-0 flex-col items-start gap-1">
                <button
                  data-shortcut="item"
                  className={cn(
                    'cursor-pointer text-start leading-6 font-medium [overflow-wrap:anywhere] hover:text-primary focus-visible:text-primary',
                    task.completed && 'text-muted-foreground line-through decoration-foreground/30',
                  )}
                  dir={dir}
                  onClick={() => setOpenId(task.id)}
                  type="button"
                >
                  {task.title}
                </button>
                {taskLabels.length > 0 && (
                  <span className="flex flex-wrap gap-1">
                    {taskLabels.map((l) => (
                      <span
                        key={l.id}
                        className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-[0.7rem] font-medium text-foreground/80"
                      >
                        <span
                          aria-hidden
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: l.color }}
                        />
                        {l.name}
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </span>
          )
        },
        header: t('ptasks.col.title'),
        sortingFn: (a, b) => a.original.title.localeCompare(b.original.title, locale),
      },
      ...(across
        ? ([
            {
              accessorFn: (task) => lookup.projects.get(task.project)?.name ?? '',
              cell: ({ row: { original: task } }) => {
                const project = lookup.projects.get(task.project)
                if (!project) return none
                return (
                  <span
                    className="flex max-w-48 items-center gap-2 text-xs font-medium"
                    title={project.name}
                  >
                    <ProjectAvatar
                      className="size-6 rounded-lg text-[0.6rem]"
                      color={project.color}
                      name={project.name}
                      src={project.avatarUrl}
                    />
                    <span className="truncate" dir="auto">
                      {project.name}
                    </span>
                  </span>
                )
              },
              header: t('ptasks.project'),
              id: 'project',
              sortingFn: (a, b) =>
                String(a.getValue('project')).localeCompare(String(b.getValue('project')), locale),
            },
          ] satisfies ColumnDef<ProjectTask>[])
        : []),
      {
        accessorFn: (task) => BOARD_STATUSES.indexOf(task.status),
        cell: ({ row: { original: task } }) => (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs font-medium whitespace-nowrap">
            <CircleDot
              aria-hidden
              className="size-3.5 shrink-0"
              style={{ color: STATUS_COLOR[task.status] }}
            />
            {t(STATUS_LABEL[task.status])}
          </span>
        ),
        header: t('ptasks.stage'),
        id: 'stage',
      },
      {
        accessorFn: (task) => PRIORITY_RANK[task.priority],
        cell: ({ row: { original: task } }) => (
          <span className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
            <PriorityFlag
              label={`${t('ptasks.priority')}: ${t(PRIORITY_LABEL[task.priority])}`}
              priority={task.priority}
            />
            {t(PRIORITY_LABEL[task.priority])}
          </span>
        ),
        header: t('ptasks.priority'),
        id: 'priority',
      },
      {
        accessorFn: (task) => (task.dueDate ? Date.parse(task.dueDate) : undefined),
        cell: ({ row: { original: task } }) => {
          const due = task.dueDate ? new Date(task.dueDate) : null
          if (!due) return none
          const overdue = !task.completed && due.getTime() < Date.now()
          return (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
                overdue ? 'bg-destructive/10 text-destructive-foreground' : 'bg-muted',
              )}
            >
              <CalendarClock aria-hidden className="size-3.5" />
              <time dateTime={task.dueDate!} suppressHydrationWarning>
                {dueLabel(due, locale)}
              </time>
            </span>
          )
        },
        header: t('ptasks.due'),
        id: 'due',
        sortUndefined: 'last',
      },
      {
        accessorFn: (task) => lookup.members.get(task.assignees[0]!)?.display,
        cell: ({ row: { original: task } }) => {
          const people = task.assignees
            .map((id) => lookup.members.get(id))
            .filter((m): m is BoardMember => Boolean(m))
          if (!people.length) return none
          return (
            <span className="flex -space-x-1.5" title={people.map((m) => m.display).join('، ')}>
              {people.slice(0, 3).map((m) => (
                <Avatar
                  key={m.id}
                  className="size-6 ring-2 ring-card"
                  id={m.id}
                  name={m.name}
                  src={m.avatarUrl}
                />
              ))}
              <span className="sr-only">{people.map((m) => m.display).join(', ')}</span>
            </span>
          )
        },
        header: t('ptasks.assignee'),
        id: 'assignees',
        sortingFn: (a, b) =>
          String(a.getValue('assignees')).localeCompare(String(b.getValue('assignees')), locale),
        sortUndefined: 'last',
      },
      {
        accessorFn: (task) =>
          task.checklist.total ? task.checklist.done / task.checklist.total : undefined,
        cell: ({ row: { original: task } }) => (
          <span className="flex items-center gap-3 text-xs font-medium whitespace-nowrap tabular-nums">
            {task.checklist.total > 0 && (
              <span
                className={cn(
                  'flex items-center gap-1',
                  task.checklist.done === task.checklist.total &&
                    'text-emerald-600 dark:text-emerald-400',
                )}
              >
                <ListChecks aria-hidden className="size-3.5" />
                <span dir="ltr">
                  {formatNumber(task.checklist.done, locale)}/
                  {formatNumber(task.checklist.total, locale)}
                </span>
              </span>
            )}
            {task.attachments > 0 && (
              <span
                className="flex items-center gap-1 text-muted-foreground"
                title={t('card.attachments')}
              >
                <Paperclip aria-hidden className="size-3.5" />
                <span dir="ltr">{formatNumber(task.attachments, locale)}</span>
              </span>
            )}
            {!task.checklist.total && !task.attachments && none}
          </span>
        ),
        header: t('ptasks.col.checklist'),
        id: 'checklist',
        sortUndefined: 'last',
      },
      {
        accessorFn: (task) => Date.parse(task.updatedAt),
        cell: ({ row: { original: task } }) => when(task.updatedAt),
        header: t('ptasks.col.updated'),
        id: 'updated',
        sortDescFirst: true,
      },
      {
        accessorFn: (task) => Date.parse(task.createdAt),
        cell: ({ row: { original: task } }) => when(task.createdAt),
        header: t('ptasks.col.created'),
        id: 'created',
        meta: { className: 'hidden 2xl:table-cell' },
        sortDescFirst: true,
      },
      ...(trash
        ? ([
            {
              accessorFn: (task) => (task.trashedAt ? Date.parse(task.trashedAt) : 0),
              cell: ({ row: { original: task } }) => <TrashLeft trashedAt={task.trashedAt} />,
              header: t('tasks.trash.col'),
              id: 'trashed',
            },
            {
              cell: ({ row: { original: task } }) => <TrashRowActions task={task} />,
              enableSorting: false,
              header: () => <span className="sr-only">{t('list.trash')}</span>,
              id: 'trashActions',
              meta: { className: 'w-24' },
            },
          ] satisfies ColumnDef<ProjectTask>[])
        : []),
    ]
  }, [across, locale, lookup, showCovers, t, trash])

  if (!tasks.length)
    return (
      <div className="tb-rise flex flex-col gap-3">
        {trash && <TrashNote />}
        <section className="flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-16 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
            {trash ? (
              <Trash2 aria-hidden className="size-6" />
            ) : (
              <ListChecks aria-hidden className="size-6" />
            )}
          </span>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {t(trash ? 'list.trash.empty' : across ? 'tasks.emptyAll' : 'ptasks.empty')}
          </p>
        </section>
      </div>
    )
  const openTask = openId === null ? undefined : tasks.find((task) => task.id === openId)

  const pills = (
    <>
      {trash && tasks.some((task) => task.canManage) && (
        <span className="contents max-sm:hidden">
          <EmptyTaskTrashButton projectIds={projects.map((p) => p.id)} />
        </span>
      )}
      <span className="contents max-sm:hidden">
        <TogglePill on={showCovers} onChange={setShowCovers}>
          <ImageIcon aria-hidden className="size-4" />
          {t('ptasks.filter.covers')}
        </TogglePill>
      </span>
      <div
        aria-label={t('ptasks.status')}
        className="flex h-9 shrink-0 items-center gap-0.5 rounded-full border bg-card p-0.5"
        role="group"
      >
        {(['open', 'done', 'any'] as const).map((value) => {
          const Icon = value === 'open' ? Circle : value === 'done' ? CircleCheck : CircleDashed
          return (
            <button
              aria-pressed={status === value}
              className={cn(
                'flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground',
                status === value && 'bg-primary/10 text-primary hover:text-primary',
              )}
              key={value}
              onClick={() => set('status', value === 'any' ? [] : [value])}
              type="button"
            >
              <Icon aria-hidden className="size-4" />
              {t(`ptasks.status.${value}`)}
            </button>
          )
        })}
      </div>
      {filters.done && (
        <RemovablePill onRemove={() => set('done', null)}>
          <CircleCheck aria-hidden className="size-4" />
          {t('ptasks.doneWithin', { n: filters.done })}
        </RemovablePill>
      )}
      {filters.approval && (
        <RemovablePill onRemove={() => set('approval', null)}>
          <Stamp aria-hidden className="size-4" />
          {t(`ptasks.approval.${filters.approval}`)}
        </RemovablePill>
      )}
      <MultiFilter
        className={filterPill}
        allIcon={<Tag aria-hidden className="size-4 text-muted-foreground" />}
        allLabel={t('ptasks.label.all')}
        label={t('ptasks.label')}
        onChange={(v) => set('label', v)}
        options={labelOptions.map(([key, l]) => ({
          icon: <Tag aria-hidden className="size-4" style={{ color: l.color }} />,
          label: l.name,
          value: key,
        }))}
        value={filters.label}
      />
      {across && (
        <MultiFilter
          className={filterPill}
          allIcon={<ProjectIcon aria-hidden className="size-4 text-muted-foreground" />}
          allLabel={t('ptasks.project.all')}
          label={t('ptasks.project')}
          onChange={(v) => set('project', v)}
          options={projects.map((p) => ({
            icon: (
              <ProjectIcon aria-hidden className="size-4" style={{ color: listColor(p.color) }} />
            ),
            label: p.name,
            value: String(p.id),
          }))}
          value={filters.project}
        />
      )}
      <MultiFilter
        className={filterPill}
        allIcon={<CircleDot aria-hidden className="size-4 text-muted-foreground" />}
        allLabel={t('ptasks.stage.all')}
        label={t('ptasks.stage')}
        onChange={(v) => set('stage', v)}
        options={BOARD_STATUSES.map((s) => ({
          icon: <CircleDot aria-hidden className="size-4" style={{ color: STATUS_COLOR[s] }} />,
          label: t(STATUS_LABEL[s]),
          value: s,
        }))}
        value={filters.stage}
      />
      <MultiFilter
        className={filterPill}
        allIcon={<Flag aria-hidden className="size-4 text-muted-foreground" />}
        allLabel={t('ptasks.priority.all')}
        label={t('ptasks.priority')}
        onChange={(v) => set('priority', v)}
        options={PRIORITIES.map((p) => ({
          icon: <Flag aria-hidden className={cn('size-4', PRIORITY_FLAG[p])} />,
          label: t(PRIORITY_LABEL[p]),
          value: p,
        }))}
        value={filters.priority}
      />
      {/* Presets, then a date range picked on a calendar that opens under the filter. */}
      <DueRangePicker
        onChange={(range) =>
          setFilters((f) => ({ ...f, due: range ? 'range' : 'all', range: range ?? null }))
        }
        onOpenChange={setRanging}
        open={ranging}
        value={filters.range}
      >
        <FilterSelect
          label={t('ptasks.due')}
          onChange={(v) => {
            // The last option only opens the calendar; the filter changes on "Apply".
            if (v === 'pick') {
              setTimeout(() => setRanging(true), 0)
              return
            }
            setFilters((f) => ({ ...f, due: v as Filters['due'], range: null }))
          }}
          value={filters.due}
        >
          {DUES.map((d) => (
            <SelectItem key={d} value={d}>
              <CalendarClock
                aria-hidden
                className={cn(
                  'size-4',
                  d === 'overdue' ? 'text-destructive' : 'text-muted-foreground',
                )}
              />
              {t(`ptasks.due.${d}` as MessageKey)}
            </SelectItem>
          ))}
          {filters.range && (
            <SelectItem value="range">
              <CalendarRange aria-hidden className="size-4 text-primary" />
              {rangeLabel(filters.range, locale)}
            </SelectItem>
          )}
          <SelectSeparator />
          <SelectItem value="pick">
            <CalendarRange aria-hidden className="size-4 text-muted-foreground" />
            {t(filters.range ? 'ptasks.due.rangeChange' : 'ptasks.due.rangePick')}
          </SelectItem>
        </FilterSelect>
      </DueRangePicker>
      <MultiFilter
        className={filterPill}
        allIcon={<Users aria-hidden className="size-4 text-muted-foreground" />}
        allLabel={t('ptasks.assignee.all')}
        label={t('ptasks.assignee')}
        onChange={(v) => set('assignee', v)}
        options={[
          {
            icon: <UserRoundCheck aria-hidden className="size-4 text-muted-foreground" />,
            label: t('ptasks.assignee.me'),
            value: 'me',
          },
          {
            icon: <CircleCheck aria-hidden className="size-4 text-muted-foreground" />,
            label: t('ptasks.assignee.mine'),
            value: 'mine',
          },
          {
            icon: <Send aria-hidden className="size-4 text-muted-foreground" />,
            label: t('ptasks.assignee.byMe'),
            value: 'byMe',
          },
          {
            icon: <UserRoundX aria-hidden className="size-4 text-muted-foreground" />,
            label: t('ptasks.assignee.none'),
            value: 'none',
          },
          ...members.map((m, i) => ({
            divider: i === 0,
            icon: <Avatar className="size-5" id={m.id} name={m.name} src={m.avatarUrl} />,
            label: m.display,
            value: String(m.id),
          })),
        ]}
        value={filters.assignee}
      />
    </>
  )

  return (
    <section
      aria-label={t(trash ? 'list.trash' : across ? 'nav.tasks' : 'project.tab.tasks')}
      // Phones, a project's tabs: the search box and the buttons keep the Files tab's 12px.
      className={cn('tb-rise flex flex-col gap-3 max-sm:[&>div>ul]:mt-1', !across && 'max-sm:pt-2')}
    >
      <DataTable
        header={
          <div className="flex flex-col gap-3 sm:mb-1">
            <FilterBar
              active={filtered}
              detached
              hideToggle
              onOpenChange={setFiltersOpen}
              open={filtersOpen}
              onClear={() => setFilters((f) => ({ ...NONE, sort: f.sort, status: f.status }))}
              onSearch={(v) => set('q', v)}
              search={t('ptasks.search')}
              value={filters.q}
            >
              {pills}
            </FilterBar>
            {trash && <TrashNote />}
          </div>
        }
        search={{ label: t('ptasks.search'), onChange: (v) => set('q', v), value: filters.q }}
        toolbarStart={phoneNew}
        toolbar={
          <>
            {trash && tasks.some((task) => task.canManage) && (
              <EmptyTaskTrashButton projectIds={projects.map((p) => p.id)} />
            )}
            <FilterToggle
              active={filtered}
              className="max-sm:size-9"
              onClick={() => setFiltersOpen((v) => !v)}
              open={filtersOpen}
            />
            <button
              aria-label={t(showCovers ? 'board.covers.hide' : 'board.covers.show')}
              aria-pressed={showCovers}
              className={cn(
                'grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border bg-card transition-colors hover:bg-muted',
                showCovers && 'border-primary/40 bg-primary/10 text-primary',
              )}
              onClick={() => setShowCovers(!showCovers)}
              title={t(showCovers ? 'board.covers.hide' : 'board.covers.show')}
              type="button"
            >
              {showCovers ? (
                <ImageIcon aria-hidden className="size-4" />
              ) : (
                <ImageOff aria-hidden className="size-4" />
              )}
            </button>
            {phoneTrash}
          </>
        }
        toolbarBelow={
          filtersOpen ? (
            <div className="flex flex-wrap items-center gap-2">
              {pills}
              {filtered && (
                <button
                  className={cn(
                    filterPill,
                    'border-transparent bg-transparent text-muted-foreground',
                  )}
                  onClick={() => setFilters((f) => ({ ...NONE, sort: f.sort, status: f.status }))}
                  type="button"
                >
                  <FilterX aria-hidden className="size-4" />
                  {t('ptasks.clear')}
                </button>
              )}
            </div>
          ) : null
        }
        card={(task) => (
          <ListCard
            across={across}
            labels={lookup.labels}
            members={lookup.members}
            onOpen={() => setOpenId(task.id)}
            onTick={(completed) => setTicks((all) => ({ ...all, [task.id]: completed }))}
            project={lookup.projects.get(task.project)}
            task={task}
            trash={trash}
          />
        )}
        // In the trash, when it went there and its actions take the dates' place.
        columns={trash ? columns.filter((c) => c.id !== 'updated' && c.id !== 'created') : columns}
        data={shown}
        empty={t('ptasks.noMatch')}
        getRowId={(task) => String(task.id)}
        label={t(across ? 'nav.tasks' : 'project.tab.tasks')}
        onRowClick={(task) => setOpenId(task.id)}
        onSortingChange={(update) => {
          const next = typeof update === 'function' ? update(sorting) : update
          set('sort', next[0] ?? null)
        }}
        sorting={sorting}
      />
      {openId !== null &&
        (trash ? (
          openTask && (
            <TrashedTaskDialog
              onClose={() => setOpenId(null)}
              projectName={lookup.projects.get(openTask.project)?.name}
              task={openTask}
            />
          )
        ) : (
          <CardLauncher onClose={() => setOpenId(null)} taskId={openId} />
        ))}
    </section>
  )
}
