'use client'

import {
  ArrowDownAZ,
  ArrowDownUp,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CalendarArrowDown,
  CalendarArrowUp,
  CalendarClock,
  CalendarPlus,
  CalendarRange,
  Circle,
  CircleCheck,
  CircleDashed,
  FilterX,
  Flag,
  ListChecks,
  type LucideIcon,
  Paperclip,
  PencilLine,
  Search,
  Send,
  Tag,
  UserRoundCheck,
  UserRoundX,
  Users,
} from 'lucide-react'
import React, { useEffect, useMemo, useState } from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import type { BoardLabel, BoardMember } from './CardDialog'
import { CardLauncher } from './CardLauncher'
import { TaskTick } from './TaskTick'
import { dueLabel, startOfDay } from './DuePicker'
import { type DueRange, DueRangePicker, rangeLabel } from './DueRangePicker'
import { ListIcon, ProjectIcon } from './entityIcons'
import { MultiFilter } from './MultiFilter'
import { type Priority, PRIORITIES, PRIORITY_FLAG, PRIORITY_LABEL, PRIORITY_RANK } from './priority'
import { PriorityFlag } from './PriorityBadge'

export type { Priority }

export type ProjectTask = {
  assignees: number[]
  attachments: number
  checklist: { done: number; total: number }
  completed: boolean
  createdAt: string
  /** Who made the card (for "assigned by me"). */
  createdBy: null | number
  dueDate: null | string
  id: number
  labels: number[]
  list: null | number
  priority: Priority
  project: number
  /** Description and checklist items as plain text, for search. */
  searchText: string
  title: string
  updatedAt: string
}

export type ProjectTaskList = { color: null | string; id: number; title: string }
export type ProjectTaskProject = { color: null | string; id: number; name: string }

/** What the list needs, for one project or for all of them (see `loadTaskRows`). */
export type ProjectTaskData = {
  labels: BoardLabel[]
  lists: ProjectTaskList[]
  meId: number
  members: BoardMember[]
  /** Only the viewer's own cards were loaded (they run none of these projects). */
  mineOnly: boolean
  projects: ProjectTaskProject[]
  tasks: ProjectTask[]
}

const STATUSES = ['open', 'done'] as const
const DUES = ['all', 'overdue', 'today', 'week', 'none'] as const
const SORTS = ['due', 'dueLate', 'priority', 'priorityLow', 'updated', 'created', 'title'] as const
const SORT_ICON: Record<(typeof SORTS)[number], LucideIcon> = {
  created: CalendarPlus,
  due: CalendarArrowUp,
  dueLate: CalendarArrowDown,
  priority: ArrowDownWideNarrow,
  priorityLow: ArrowUpNarrowWide,
  title: ArrowDownAZ,
  updated: PencilLine,
}

/** Multi-choice filters hold every ticked value; empty means no filter. A card matches any. */
type Filters = {
  assignee: string[]
  /** `range` = the `range` field below, picked with the calendar button. */
  due: (typeof DUES)[number] | 'range'
  label: string[]
  list: string[]
  priority: string[]
  project: string[]
  range: DueRange | null
  q: string
  sort: (typeof SORTS)[number]
  status: (typeof STATUSES)[number][]
}

const INITIAL: Filters = {
  assignee: [],
  due: 'all',
  label: [],
  list: [],
  priority: [],
  project: [],
  range: null,
  q: '',
  sort: 'due',
  // Open cards first: done ones are a click away.
  status: ['open'],
}

/** No filter at all (what "clear filters" goes back to; the sort stays). */
const NONE: Filters = { ...INITIAL, status: [] }

const sameSet = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((x) => b.includes(x))
    : a === b

/** Filters and sort are kept in the browser, per list (/tasks, or each project's Tasks tab). */
const storageKey = (scope: 'all' | 'project', projectId?: number) =>
  `taskban:task-filters:${scope === 'all' ? 'all' : projectId}`

/** A saved filter set, with anything stale or unknown put back to its default. */
const restore = (raw: null | string): Filters => {
  try {
    const saved = JSON.parse(raw ?? '') as Partial<Record<keyof Filters, unknown>>
    const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
      allowed.includes(value as T) ? (value as T) : fallback
    const text = (value: unknown, fallback: string) =>
      typeof value === 'string' ? value : fallback
    // Lists of strings; an older single value ("all" = none) still loads.
    const many = (value: unknown, fallback: string[]): string[] =>
      Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string')
        : typeof value === 'string'
          ? value === 'all'
            ? []
            : [value]
          : fallback
    const r = saved.range as { from?: string; to?: string } | null | undefined
    const range =
      r && r.from && r.to && !Number.isNaN(Date.parse(r.from)) && !Number.isNaN(Date.parse(r.to))
        ? { from: new Date(r.from), to: new Date(r.to) }
        : null
    return {
      assignee: many(saved.assignee, INITIAL.assignee),
      due: range ? 'range' : pick(saved.due, DUES, INITIAL.due),
      label: many(saved.label, INITIAL.label),
      list: many(saved.list, INITIAL.list),
      priority: many(saved.priority, INITIAL.priority),
      project: many(saved.project, INITIAL.project),
      q: text(saved.q, INITIAL.q),
      range,
      sort: pick(saved.sort, SORTS, INITIAL.sort),
      status: many(saved.status, INITIAL.status).filter((v): v is (typeof STATUSES)[number] =>
        STATUSES.includes(v as (typeof STATUSES)[number]),
      ),
    }
  } catch {
    return INITIAL
  }
}

/** Labels are per project; across projects the filter goes by name ("Bug" in any project). */
const labelKey = (name: string) => name.trim().toLocaleLowerCase()

const listColor = (color: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'
const DAY = 24 * 3600 * 1000
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

/** Persian and Arabic letters vary (ی/ي, ک/ك) and digits come in three scripts; search ignores both. */
const normalize = (text: string) =>
  text
    .toLocaleLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/‌/g, ' ')
    .trim()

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
        className={cn(
          'mb-0 h-10 w-full min-w-0 rounded-xl bg-card text-sm',
          value !== 'all' && 'border-primary/40 bg-primary/5 text-primary',
        )}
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
export const ProjectTasks: React.FC<ProjectTaskData & { scope: 'all' | 'project' }> = ({
  labels,
  lists,
  meId,
  members,
  mineOnly,
  projects,
  scope,
  tasks,
}) => {
  const { dir, locale, t } = useI18n()
  const across = scope === 'all'
  const [filters, setFilters] = useState<Filters>(INITIAL)
  const [ranging, setRanging] = useState(false)
  const key = storageKey(scope, projects[0]?.id)
  // Read after mount (the server has no storage), then save every change.
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    setFilters(restore(window.localStorage.getItem(key)))
    setRestored(true)
  }, [key])
  useEffect(() => {
    if (restored) window.localStorage.setItem(key, JSON.stringify(filters))
  }, [filters, key, restored])
  const [openId, setOpenId] = useState<null | number>(null)
  // Ticks done here show at once (and count for the status filter) until fresh data arrives.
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
      lists: new Map(lists.map((l) => [l.id, l])),
      members: new Map(members.map((m) => [m.id, m])),
      projects: new Map(projects.map((p) => [p.id, p])),
    }),
    [labels, lists, members, projects],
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
        filters.assignee.length &&
        !filters.assignee.some((a) => {
          if (a === 'me') return task.assignees.includes(meId)
          if (a === 'none') return !task.assignees.length
          if (a === 'byMe')
            return task.createdBy === meId && task.assignees.some((id) => id !== meId)
          return task.assignees.includes(Number(a))
        })
      )
        return false
      if (filters.list.length && !filters.list.includes(String(task.list))) return false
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
      if (filters.due !== 'all') {
        const due = task.dueDate ? new Date(task.dueDate) : null
        if (filters.due === 'none') return !due
        if (!due) return false
        if (filters.due === 'overdue') return !task.completed && due < now
        if (filters.due === 'today') return sameDay(due, now)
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
    const dueTime = (task: ProjectTask) =>
      task.dueDate ? Date.parse(task.dueDate) : Number.POSITIVE_INFINITY
    // Cards without a due date go last either way.
    const dueLate = (task: ProjectTask) =>
      task.dueDate ? Date.parse(task.dueDate) : Number.NEGATIVE_INFINITY
    return result.sort((a, b) => {
      switch (filters.sort) {
        case 'dueLate':
          return dueLate(b) - dueLate(a)
        case 'priority':
          return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || dueTime(a) - dueTime(b)
        case 'priorityLow':
          return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || dueTime(a) - dueTime(b)
        case 'updated':
          return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
        case 'created':
          return Date.parse(b.createdAt) - Date.parse(a.createdAt)
        case 'title':
          return a.title.localeCompare(b.title, locale)
        default:
          // Open cards first, then the nearest due date; cards without one last.
          return Number(a.completed) - Number(b.completed) || dueTime(a) - dueTime(b)
      }
    })
  }, [all, filters, locale, lookup, meId])

  const filtered = Object.entries(filters).some(
    ([key, value]) => key !== 'sort' && !sameSet(value, NONE[key as keyof Filters]),
  )

  if (!tasks.length)
    return (
      <section className="tb-rise flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-16 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <ListChecks aria-hidden className="size-6" />
        </span>
        <p className="max-w-md text-sm leading-6 text-muted-foreground">
          {t(mineOnly ? 'tasks.emptyMine' : across ? 'tasks.emptyAll' : 'ptasks.empty')}
        </p>
      </section>
    )

  return (
    <section
      aria-label={t(across ? 'nav.tasks' : 'project.tab.tasks')}
      className="tb-rise flex flex-col gap-3"
    >
      <div className="flex flex-col gap-2 rounded-2xl border bg-card/50 p-2.5">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label={t('ptasks.search')}
            className="h-10 rounded-xl bg-card ps-9 text-sm"
            onChange={(e) => set('q', e.target.value)}
            placeholder={t('ptasks.search')}
            type="search"
            value={filters.q}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[repeat(6,minmax(0,1fr))_auto] [&>*]:w-full">
          <MultiFilter
            allIcon={<CircleDashed aria-hidden className="size-4 text-muted-foreground" />}
            allLabel={t('ptasks.status.all')}
            label={t('ptasks.status')}
            onChange={(v) => set('status', v as Filters['status'])}
            options={[
              {
                icon: <Circle aria-hidden className="size-4 text-muted-foreground" />,
                label: t('ptasks.status.open'),
                value: 'open',
              },
              {
                icon: <CircleCheck aria-hidden className="size-4 text-emerald-600" />,
                label: t('ptasks.status.done'),
                value: 'done',
              },
            ]}
            value={filters.status}
          />
          <MultiFilter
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
          {across ? (
            <MultiFilter
              allIcon={<ProjectIcon aria-hidden className="size-4 text-muted-foreground" />}
              allLabel={t('ptasks.project.all')}
              label={t('ptasks.project')}
              onChange={(v) => set('project', v)}
              options={projects.map((p) => ({
                icon: (
                  <ProjectIcon
                    aria-hidden
                    className="size-4"
                    style={{ color: listColor(p.color) }}
                  />
                ),
                label: p.name,
                value: String(p.id),
              }))}
              value={filters.project}
            />
          ) : (
            <MultiFilter
              allIcon={<ListIcon aria-hidden className="size-4 text-muted-foreground" />}
              allLabel={t('ptasks.list.all')}
              label={t('ptasks.list')}
              onChange={(v) => set('list', v)}
              options={lists.map((l) => ({
                icon: (
                  <ListIcon aria-hidden className="size-4" style={{ color: listColor(l.color) }} />
                ),
                label: l.title,
                value: String(l.id),
              }))}
              value={filters.list}
            />
          )}
          <MultiFilter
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
          <MultiFilter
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
            onChange={(range) => setFilters((f) => ({ ...f, due: range ? 'range' : 'all', range }))}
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
          {/* Usable only while some filter (search included) is set. */}
          <button
            className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-card px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive disabled:cursor-default disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-card disabled:hover:text-muted-foreground"
            disabled={!filtered}
            onClick={() => setFilters((f) => ({ ...NONE, sort: f.sort }))}
            title={t('ptasks.clear')}
            type="button"
          >
            <FilterX aria-hidden className="size-4" />
            <span className="lg:sr-only xl:not-sr-only">{t('ptasks.clear')}</span>
          </button>
        </div>
      </div>

      <div className="flex min-h-8 items-center justify-between gap-2 px-1">
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {shown.length !== tasks.length
            ? t('ptasks.countOf', { n: shown.length, total: tasks.length })
            : t('ptasks.count', { n: tasks.length })}
        </p>
        <div className="flex items-center gap-1">
          <Select
            dir={dir}
            onValueChange={(v) => set('sort', v as Filters['sort'])}
            value={filters.sort}
          >
            <SelectTrigger
              aria-label={t('ptasks.sort')}
              className="mb-0 h-9 min-w-0 gap-1.5 rounded-xl bg-card text-xs font-medium"
              title={t('ptasks.sort')}
            >
              <ArrowDownUp aria-hidden className="size-3.5 text-muted-foreground" />
              <span className="text-muted-foreground">{t('ptasks.sort')}:</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {SORTS.map((s) => {
                const Icon = SORT_ICON[s]
                return (
                  <SelectItem key={s} value={s}>
                    <Icon aria-hidden className="size-4 text-muted-foreground" />
                    {t(`ptasks.sort.${s}` as MessageKey)}
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        </div>
      </div>

      {shown.length ? (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {shown.map((task) => {
            const list = task.list === null ? undefined : lookup.lists.get(task.list)
            const project = across ? lookup.projects.get(task.project) : undefined
            const taskLabels = task.labels
              .map((id) => lookup.labels.get(id))
              .filter((l): l is BoardLabel => Boolean(l))
            const people = task.assignees
              .map((id) => lookup.members.get(id))
              .filter((m): m is BoardMember => Boolean(m))
            const due = task.dueDate ? new Date(task.dueDate) : null
            const overdue = due && !task.completed && due.getTime() < Date.now()
            return (
              <li key={task.id} className="flex items-start transition-colors hover:bg-muted/50">
                <TaskTick
                  canTick={task.assignees.includes(meId)}
                  className="ms-2 mt-2.5"
                  completed={task.completed}
                  onChange={(completed) => setTicks((all) => ({ ...all, [task.id]: completed }))}
                  taskId={task.id}
                />
                <button
                  className="flex min-w-0 flex-1 cursor-pointer flex-col gap-2 py-3 ps-1 pe-4 text-start focus-visible:bg-muted/50 focus-visible:outline-none sm:flex-row sm:items-center sm:gap-4"
                  onClick={() => setOpenId(task.id)}
                  type="button"
                >
                  <span className="flex min-w-0 flex-1 items-start gap-1.5">
                    <PriorityFlag
                      label={`${t('ptasks.priority')}: ${t(PRIORITY_LABEL[task.priority])}`}
                      priority={task.priority}
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span
                        className={cn(
                          'block text-sm leading-6 font-medium [overflow-wrap:anywhere]',
                          task.completed &&
                            'text-muted-foreground line-through decoration-foreground/30',
                        )}
                        dir="auto"
                      >
                        {task.title}
                      </span>
                      {taskLabels.length > 0 && (
                        <span className="flex flex-wrap gap-1">
                          {taskLabels.map((l) => (
                            <span
                              key={l.id}
                              className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] font-bold text-white"
                              style={{ background: l.color }}
                            >
                              <Tag aria-hidden className="size-3 shrink-0" />
                              {l.name}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  </span>

                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 ps-5 text-xs text-muted-foreground sm:shrink-0 sm:ps-0">
                    {project && (
                      <span
                        className="flex max-w-44 items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5 font-medium"
                        title={t('ptasks.project')}
                      >
                        <ProjectIcon
                          aria-hidden
                          className="size-3.5 shrink-0"
                          style={{ color: listColor(project.color) }}
                        />
                        <span className="truncate" dir="auto">
                          {project.name}
                        </span>
                      </span>
                    )}
                    {list && (
                      <span
                        className="flex max-w-40 items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5 font-medium"
                        title={t('ptasks.list')}
                      >
                        <ListIcon
                          aria-hidden
                          className="size-3.5 shrink-0"
                          style={{ color: listColor(list.color) }}
                        />
                        <span className="truncate" dir="auto">
                          {list.title}
                        </span>
                      </span>
                    )}
                    {due && (
                      <span
                        className={cn(
                          'flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium',
                          overdue ? 'bg-destructive/10 text-destructive' : 'bg-muted',
                        )}
                      >
                        <CalendarClock aria-hidden className="size-3.5" />
                        <time dateTime={task.dueDate!}>{dueLabel(due, locale)}</time>
                      </span>
                    )}
                    {task.checklist.total > 0 && (
                      <span
                        className={cn(
                          'flex items-center gap-1 font-medium tabular-nums',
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
                        className="flex items-center gap-1 font-medium tabular-nums"
                        title={t('card.attachments')}
                      >
                        <Paperclip aria-hidden className="size-3.5" />
                        <span dir="ltr">{formatNumber(task.attachments, locale)}</span>
                      </span>
                    )}
                    <span className="flex min-w-6 -space-x-1.5 sm:justify-end rtl:space-x-reverse">
                      {people.slice(0, 3).map((m) => (
                        <Avatar
                          key={m.id}
                          className="size-6 ring-2 ring-card"
                          id={m.id}
                          name={m.name}
                          src={m.avatarUrl}
                        />
                      ))}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed px-6 py-12 text-center">
          <Search aria-hidden className="size-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t('ptasks.noMatch')}</p>
        </div>
      )}
      {openId !== null && <CardLauncher onClose={() => setOpenId(null)} taskId={openId} />}
    </section>
  )
}
