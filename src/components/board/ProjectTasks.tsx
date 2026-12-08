'use client'

import { CalendarClock, ListChecks, Paperclip, Search, X } from 'lucide-react'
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
import { dueLabel } from './DuePicker'
import { type Priority, PRIORITIES, PRIORITY_DOT, PRIORITY_LABEL, PRIORITY_RANK } from './priority'
import { PriorityBadge } from './PriorityBadge'

export type { Priority }

export type ProjectTask = {
  assignees: number[]
  attachments: number
  checklist: { done: number; total: number }
  completed: boolean
  createdAt: string
  dueDate: null | string
  id: number
  labels: number[]
  list: null | number
  priority: Priority
  /** Description and checklist items as plain text, for search. */
  searchText: string
  title: string
  updatedAt: string
}

export type ProjectTaskList = { color: null | string; id: number; title: string }

const STATUSES = ['all', 'open', 'done'] as const
const DUES = ['all', 'overdue', 'today', 'week', 'none'] as const
const SORTS = ['due', 'priority', 'updated', 'created', 'title'] as const

type Filters = {
  assignee: string
  due: (typeof DUES)[number]
  label: string
  list: string
  priority: string
  q: string
  sort: (typeof SORTS)[number]
  status: (typeof STATUSES)[number]
}

const INITIAL: Filters = {
  assignee: 'all',
  due: 'all',
  label: 'all',
  list: 'all',
  priority: 'all',
  q: '',
  sort: 'due',
  status: 'all',
}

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
          'mb-0 h-10 min-w-0 rounded-xl bg-card text-sm',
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
 * Every card of a project as one list, with a title search and filters for status, assignee,
 * column, label, priority and due date. A row opens the card's form right here.
 */
export const ProjectTasks: React.FC<{
  labels: BoardLabel[]
  lists: ProjectTaskList[]
  meId: number
  members: BoardMember[]
  tasks: ProjectTask[]
}> = ({ labels, lists, meId, members, tasks }) => {
  const { dir, locale, t } = useI18n()
  const [filters, setFilters] = useState<Filters>(INITIAL)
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
    }),
    [labels, lists, members],
  )

  const shown = useMemo(() => {
    const now = new Date()
    const q = normalize(filters.q)
    const result = all.filter((task) => {
      if (q && !normalize(`${task.title} ${task.searchText}`).includes(q)) return false
      if (filters.status === 'open' && task.completed) return false
      if (filters.status === 'done' && !task.completed) return false
      if (filters.assignee === 'me' && !task.assignees.includes(meId)) return false
      if (filters.assignee === 'none' && task.assignees.length) return false
      if (/^\d+$/.test(filters.assignee) && !task.assignees.includes(Number(filters.assignee)))
        return false
      if (filters.list !== 'all' && String(task.list) !== filters.list) return false
      if (filters.label !== 'all' && !task.labels.includes(Number(filters.label))) return false
      if (filters.priority !== 'all' && task.priority !== filters.priority) return false
      if (filters.due !== 'all') {
        const due = task.dueDate ? new Date(task.dueDate) : null
        if (filters.due === 'none') return !due
        if (!due) return false
        if (filters.due === 'overdue') return !task.completed && due < now
        if (filters.due === 'today') return sameDay(due, now)
        if (filters.due === 'week') return due >= now && due.getTime() <= now.getTime() + 7 * DAY
      }
      return true
    })
    const dueTime = (task: ProjectTask) =>
      task.dueDate ? Date.parse(task.dueDate) : Number.POSITIVE_INFINITY
    return result.sort((a, b) => {
      switch (filters.sort) {
        case 'priority':
          return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || dueTime(a) - dueTime(b)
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
  }, [all, filters, locale, meId])

  const filtered = Object.entries(filters).some(
    ([key, value]) => key !== 'sort' && value !== INITIAL[key as keyof Filters],
  )

  if (!tasks.length)
    return (
      <section className="tb-rise flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-16 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <ListChecks aria-hidden className="size-6" />
        </span>
        <p className="max-w-md text-sm leading-6 text-muted-foreground">{t('ptasks.empty')}</p>
      </section>
    )

  return (
    <section aria-label={t('project.tab.tasks')} className="tb-rise flex flex-col gap-3">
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7 [&>button]:w-full">
          <FilterSelect
            label={t('ptasks.status')}
            onChange={(v) => set('status', v as Filters['status'])}
            value={filters.status}
          >
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`ptasks.status.${s}` as MessageKey)}
              </SelectItem>
            ))}
          </FilterSelect>
          <FilterSelect
            label={t('ptasks.assignee')}
            onChange={(v) => set('assignee', v)}
            value={filters.assignee}
          >
            <SelectItem value="all">{t('ptasks.assignee.all')}</SelectItem>
            <SelectItem value="me">{t('ptasks.assignee.me')}</SelectItem>
            <SelectItem value="none">{t('ptasks.assignee.none')}</SelectItem>
            {members.length > 0 && <SelectSeparator />}
            {members.map((m) => (
              <SelectItem key={m.id} value={String(m.id)}>
                <Avatar className="size-5" id={m.id} name={m.name} src={m.avatarUrl} />
                <span dir="auto">{m.display}</span>
              </SelectItem>
            ))}
          </FilterSelect>
          <FilterSelect
            label={t('ptasks.list')}
            onChange={(v) => set('list', v)}
            value={filters.list}
          >
            <SelectItem value="all">{t('ptasks.list.all')}</SelectItem>
            {lists.map((l) => (
              <SelectItem key={l.id} value={String(l.id)}>
                <span
                  aria-hidden
                  className="size-2.5 rounded-full"
                  style={{ background: listColor(l.color) }}
                />
                <span dir="auto">{l.title}</span>
              </SelectItem>
            ))}
          </FilterSelect>
          <FilterSelect
            label={t('ptasks.label')}
            onChange={(v) => set('label', v)}
            value={filters.label}
          >
            <SelectItem value="all">{t('ptasks.label.all')}</SelectItem>
            {labels.map((l) => (
              <SelectItem key={l.id} value={String(l.id)}>
                <span
                  aria-hidden
                  className="size-2.5 rounded-full"
                  style={{ background: l.color }}
                />
                <span dir="auto">{l.name}</span>
              </SelectItem>
            ))}
          </FilterSelect>
          <FilterSelect
            label={t('ptasks.priority')}
            onChange={(v) => set('priority', v)}
            value={filters.priority}
          >
            <SelectItem value="all">{t('ptasks.priority.all')}</SelectItem>
            {PRIORITIES.map((p) => (
              <SelectItem key={p} value={p}>
                <span aria-hidden className={cn('size-2.5 rounded-full', PRIORITY_DOT[p])} />
                {t(PRIORITY_LABEL[p])}
              </SelectItem>
            ))}
          </FilterSelect>
          <FilterSelect
            label={t('ptasks.due')}
            onChange={(v) => set('due', v as Filters['due'])}
            value={filters.due}
          >
            {DUES.map((d) => (
              <SelectItem key={d} value={d}>
                {t(`ptasks.due.${d}` as MessageKey)}
              </SelectItem>
            ))}
          </FilterSelect>
          <Select
            dir={dir}
            onValueChange={(v) => set('sort', v as Filters['sort'])}
            value={filters.sort}
          >
            <SelectTrigger
              aria-label={t('ptasks.sort')}
              className="mb-0 h-10 min-w-0 rounded-xl bg-card text-sm"
              title={t('ptasks.sort')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`ptasks.sort.${s}` as MessageKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex min-h-8 items-center justify-between gap-2 px-1">
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {filtered
            ? t('ptasks.countOf', { n: shown.length, total: tasks.length })
            : t('ptasks.count', { n: tasks.length })}
        </p>
        {filtered && (
          <button
            className="flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => setFilters((f) => ({ ...INITIAL, sort: f.sort }))}
            type="button"
          >
            <X aria-hidden className="size-3.5" />
            {t('ptasks.clear')}
          </button>
        )}
      </div>

      {shown.length ? (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {shown.map((task) => {
            const list = task.list === null ? undefined : lookup.lists.get(task.list)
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
                  <span className="flex min-w-0 flex-1 items-start gap-2.5">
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
                              className="rounded-full px-2 py-0.5 text-[0.65rem] font-bold text-white"
                              style={{ background: l.color }}
                            >
                              {l.name}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  </span>

                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 ps-6 text-xs text-muted-foreground sm:shrink-0 sm:ps-0">
                    {list && (
                      <span className="flex max-w-40 items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5 font-medium">
                        <span
                          aria-hidden
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: listColor(list.color) }}
                        />
                        <span className="truncate" dir="auto">
                          {list.title}
                        </span>
                      </span>
                    )}
                    <PriorityBadge
                      label={t(PRIORITY_LABEL[task.priority])}
                      priority={task.priority}
                      title={t('ptasks.priority')}
                    />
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
