'use client'

import {
  Archive,
  ArrowDownUp,
  BadgeCheck,
  CalendarClock,
  CircleCheck,
  ListChecks,
  Paperclip,
  PencilLine,
  Ellipsis,
  Eye,
  EyeOff,
  Plus,
  Repeat,
  CircleDashed,
  CircleDot,
  Pin,
} from 'lucide-react'
import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { generateKeyBetween } from 'fractional-indexing'
import { useRouter } from 'next/navigation'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Avatar } from '@/components/shell/Avatar'
import { percentOf } from '@/components/shell/ProgressBar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { byOrder } from '@/lib/order'
import { setFolded } from '@/lib/projectFold'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { useShowArchived, useShowCovers, useShowProgress, useShowTagNames } from './boardPrefs'
import { useCardDrafts } from './cardDrafts'
import { type BoardLabel, type BoardMember, CardDialog } from './CardDialog'
import { dueLabel } from './DuePicker'
import { type Priority, PRIORITY_LABEL } from './priority'
import { PriorityFlag } from './PriorityBadge'
import { STATUS_LABEL, STATUSES, type TaskStatus } from './status'

export type BoardTask = {
  /** Approvers who already ticked approval. */
  approvals: number[]
  approved: boolean
  approvers: number[]
  archived: boolean
  assignees: number[]
  /** How many files are attached to the card. */
  attachments: number
  checklist: { done: number; total: number }
  completed: boolean
  /** Address of the cover image, if the card has one. */
  cover: null | string
  createdBy: null | number
  createdAt: string
  dueDate: null | string
  id: number
  labels: number[]
  order: string
  /** Pinned to the top of its column; pins keep their own manual order. */
  pinned: boolean
  priority: Priority
  /** An occurrence of a repeating task. */
  repeats: boolean
  status: TaskStatus
  title: string
  updatedAt: string
}

export type { BoardLabel, BoardMember }

const SORTS = ['manual', 'created-desc', 'created-asc', 'updated-desc', 'updated-asc'] as const
type Sort = (typeof SORTS)[number]

const SORT_LABEL: Record<Sort, MessageKey> = {
  manual: 'board.sort.manual',
  'created-desc': 'board.sort.createdDesc',
  'created-asc': 'board.sort.createdAsc',
  'updated-desc': 'board.sort.updatedDesc',
  'updated-asc': 'board.sort.updatedAsc',
}

/** Pinned cards first, each group in its manual order. */
const byPin = (a: BoardTask, b: BoardTask) => Number(b.pinned) - Number(a.pinned) || byOrder(a, b)

/** Pinned cards stay on top in their manual order whatever the sort; the sort applies below them. */
const sortTasks = (tasks: BoardTask[], sort: Sort) => {
  if (sort === 'manual') return [...tasks].sort(byPin)
  const [field, dir] = sort.split('-') as ['created' | 'updated', 'asc' | 'desc']
  const key = field === 'created' ? 'createdAt' : 'updatedAt'
  const sign = dir === 'asc' ? 1 : -1
  return [
    ...tasks.filter((x) => x.pinned).sort(byOrder),
    ...tasks
      .filter((x) => !x.pinned)
      .sort((a, b) => sign * (Date.parse(a[key]) - Date.parse(b[key]))),
  ]
}

/**
 * `task` put into `list` (which must not hold it) at `index`, kept inside its own group: a pinned
 * card never lands among the unpinned ones, nor the other way round.
 */
const insertInGroup = (list: BoardTask[], task: BoardTask, index: number) => {
  const pins = list.filter((x) => x.pinned).length
  const at = task.pinned ? Math.min(index, pins) : Math.max(index, pins)
  return [...list.slice(0, at), task, ...list.slice(at)]
}

/** An order key for the card at `index`, between its neighbours in the same group. */
const keyInGroup = (list: BoardTask[], index: number) => {
  const { pinned } = list[index]
  const prev = list[index - 1]
  const next = list[index + 1]
  return keyBetween(
    prev?.pinned === pinned ? prev.order : null,
    next?.pinned === pinned ? next.order : null,
  )
}

/** Card sort is a per-viewer preference, per project and column. */
const SORT_KEY = (column: string) => `taskban:column-sort:${column}`
const readSort = (column: string): Sort => {
  try {
    const value = window.localStorage.getItem(SORT_KEY(column))
    return SORTS.includes(value as Sort) ? (value as Sort) : 'manual'
  } catch {
    return 'manual'
  }
}
const writeSort = (column: string, sort: Sort) => {
  try {
    window.localStorage.setItem(SORT_KEY(column), sort)
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
}

/** REST call as the signed-in user; Payload's own error message on failure. */
const api = async (
  path: string,
  method: 'PATCH' | 'POST',
  data: Record<string, unknown>,
  fallback: string,
) => {
  const res = await fetch(`/api/${path}`, {
    body: JSON.stringify(data),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method,
  })
  const body = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
  if (!res.ok) throw new Error(body.errors?.[0]?.message || fallback)
}

const taskKey = (id: number) => `t-${id}`
const columnKey = (status: TaskStatus) => `s-${status}`

/** A fractional key between two neighbours; a fresh one after `prev` if old keys are not valid. */
const keyBetween = (prev: null | string, next: null | string) => {
  try {
    return generateKeyBetween(prev, next)
  } catch {
    try {
      return generateKeyBetween(prev, null)
    } catch {
      return `${prev ?? 'a0'}V`
    }
  }
}

export type Lookup = {
  /** Cards with an unsaved draft in this browser. */
  drafts: Set<number>
  labels: Map<number, BoardLabel>
  members: Map<number, BoardMember>
  /** The project whose per-project view options apply to these cards. */
  projectId?: number
}

/** The card face, shared by the column and the floating copy while dragging. */
export const CardFace: React.FC<{
  /** Extra content at the bottom of the card (the task list shows the project here). */
  footer?: React.ReactNode
  lookup: Lookup
  /** Pins or unpins the card; without it a pinned card only shows the pin. */
  onPin?: () => void
  overlay?: boolean
  sort?: Sort
  task: BoardTask
}> = ({ footer, lookup, onPin, overlay, task }) => {
  const { locale, t } = useI18n()
  const labels = task.labels
    .map((id) => lookup.labels.get(id))
    .filter((l): l is BoardLabel => Boolean(l))
  const people = task.assignees
    .map((id) => lookup.members.get(id))
    .filter((m): m is BoardMember => Boolean(m))
  const due = task.dueDate ? new Date(task.dueDate) : null
  const overdue = due && !task.completed && due.getTime() < Date.now() - 12 * 3600 * 1000
  const dueText = due && dueLabel(due, locale)
  const [showCovers] = useShowCovers()
  const cover = showCovers ? task.cover : null
  const [showTagNames, setShowTagNames] = useShowTagNames(lookup.projectId ?? 0)

  return (
    <div
      className={cn(
        'group/card flex flex-col gap-1.5 rounded-lg border bg-card px-3 py-2 shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-colors dark:bg-muted',
        overlay
          ? 'rotate-2 cursor-grabbing border-primary/40 shadow-xl'
          : 'hover:border-primary/30',
        task.completed && !overlay && 'opacity-80',
        task.archived && !overlay && 'border-dashed opacity-60',
        cover && 'overflow-hidden pt-0',
      )}
    >
      {cover && (
        // The whole image, centred (a tall or wide one is not cropped).
        <span className="-mx-3 flex max-h-44 justify-center bg-foreground/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            className="mx-auto max-h-44 w-auto max-w-full object-contain object-center"
            draggable={false}
            loading="lazy"
            src={cover}
          />
        </span>
      )}
      {labels.length > 0 && (
        // Colour strips, as on a physical card; the name shows on hover and to screen readers.
        <ul className={cn('flex flex-wrap gap-1', !cover && 'pt-1')}>
          {labels.map((l) => (
            <li key={l.id} className="max-w-full">
              {/* Clicking a tag flips the same per-project setting as the toolbar button. */}
              <button
                aria-pressed={showTagNames}
                className={cn(
                  'block cursor-pointer rounded-full',
                  showTagNames
                    ? 'max-w-full truncate px-2 py-0.5 text-xs font-medium leading-4 text-white'
                    : 'h-2 w-10',
                )}
                onClick={(e) => {
                  e.stopPropagation()
                  setShowTagNames(!showTagNames)
                }}
                onKeyDown={(e) => e.stopPropagation()}
                style={{ background: l.color }}
                title={l.name}
                type="button"
              >
                {showTagNames ? l.name : <span className="sr-only">{l.name}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-start gap-2 text-sm font-medium leading-6">
        {/* Every card has a priority: a coloured flag before the title. */}
        <PriorityFlag
          label={`${t('ptasks.priority')}: ${t(PRIORITY_LABEL[task.priority])}`}
          priority={task.priority}
        />
        <span
          className={cn(
            'min-w-0 flex-1 [overflow-wrap:anywhere]',
            task.completed && 'line-through decoration-foreground/30',
          )}
        >
          {task.title}
          {lookup.drafts.has(task.id) && (
            <span className="ms-1.5 inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 align-[0.1em] text-[0.65rem] font-medium text-amber-700 dark:text-amber-300">
              <PencilLine aria-hidden className="size-3" />
              {t('draft.badge')}
            </span>
          )}
        </span>
        {onPin ? (
          <button
            aria-label={t(task.pinned ? 'card.unpin' : 'card.pin')}
            aria-pressed={task.pinned}
            className={cn(
              '-my-0.5 -me-1.5 grid size-7 shrink-0 cursor-pointer place-items-center rounded-md transition-[color,background-color,opacity] hover:bg-foreground/[0.06] hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              task.pinned
                ? 'text-foreground'
                : // Shown on hover; touch screens pin from the card's menu instead.
                  'text-muted-foreground opacity-0 group-hover/card:opacity-100 pointer-coarse:hidden',
            )}
            onClick={(e) => {
              e.stopPropagation()
              onPin()
            }}
            // Keep the press on the pin from starting a card drag or opening the card.
            onKeyDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            title={t(task.pinned ? 'card.unpin' : 'card.pin')}
            type="button"
          >
            <Pin aria-hidden className={cn('size-3.5', task.pinned && 'fill-current')} />
          </button>
        ) : (
          task.pinned && (
            <span className="grid size-7 shrink-0 -my-0.5 -me-1.5 place-items-center text-foreground" title={t('card.pinned')}>
              <Pin aria-hidden className="size-3.5 fill-current" />
              <span className="sr-only">{t('card.pinned')}</span>
            </span>
          )
        )}
      </p>
      {(dueText ||
        task.checklist.total > 0 ||
        task.attachments > 0 ||
        task.archived ||
        people.length > 0 ||
        (task.completed && task.approvers.length > 0)) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {task.completed && task.approvers.length > 0 && (
            <span
              className={cn(
                'flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold tabular-nums',
                task.approved
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
              )}
              title={t(task.approved ? 'card.approved' : 'card.awaitingApproval')}
            >
              <BadgeCheck aria-hidden className="size-3.5" />
              {task.approved ? (
                t('card.approved')
              ) : (
                <span dir="ltr">
                  {formatNumber(task.approvals.length, locale)}/
                  {formatNumber(task.approvers.length, locale)}
                </span>
              )}
            </span>
          )}
          {task.archived && (
            <span className="flex items-center gap-1 rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-medium">
              <Archive aria-hidden className="size-3.5" />
              {t('card.archived')}
            </span>
          )}
          {dueText && (
            <span
              className={cn(
                'flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium',
                overdue ? 'bg-destructive/10 text-destructive-foreground' : 'bg-foreground/[0.06]',
              )}
            >
              <CalendarClock aria-hidden className="size-3.5" />
              <time dateTime={task.dueDate!}>{dueText}</time>
              {task.repeats && (
                <Repeat aria-label={t('repeat.series.badge')} className="size-3.5 text-primary" />
              )}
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
          {people.length > 0 && (
            <span className="ms-auto flex shrink-0 -space-x-1.5">
              {people.slice(0, 3).map((m) => (
                <Avatar
                  key={m.id}
                  className="size-6 ring-2 ring-card dark:ring-muted"
                  id={m.id}
                  name={m.name}
                  src={m.avatarUrl}
                />
              ))}
            </span>
          )}
        </div>
      )}
      {footer}
    </div>
  )
}

const SortableCard: React.FC<{
  canDrag: boolean
  lookup: Lookup
  onOpen: () => void
  onPin?: () => void
  sort: Sort
  task: BoardTask
}> = ({ canDrag, lookup, onOpen, onPin, sort, task }) => {
  const { t } = useI18n()
  const { attributes, isDragging, listeners, setNodeRef, transform, transition } = useSortable({
    disabled: !canDrag,
    id: taskKey(task.id),
  })
  return (
    <li
      ref={setNodeRef}
      className={cn(
        'tb-card cursor-pointer touch-manipulation rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary',
        canDrag && 'active:cursor-grabbing',
        isDragging && 'opacity-40',
      )}
      onClick={onOpen}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      title={canDrag ? t('card.dragHint') : undefined}
      {...attributes}
      {...listeners}
      data-shortcut="item"
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e)
        // While dragging, Enter drops the card.
        if (isDragging || e.defaultPrevented || e.key !== 'Enter' || e.target !== e.currentTarget)
          return
        e.preventDefault()
        onOpen()
      }}
      // A card nobody may drag still takes the keyboard.
      tabIndex={0}
    >
      <CardFace lookup={lookup} onPin={onPin} sort={sort} task={task} />
    </li>
  )
}

/** Progress of a column: checklist items, or one unit per card without a checklist (done when done). */
const progressOf = (tasks: BoardTask[]) =>
  tasks.reduce(
    (acc, task) =>
      task.checklist.total
        ? { done: acc.done + task.checklist.done, total: acc.total + task.checklist.total }
        : { done: acc.done + (task.completed ? 1 : 0), total: acc.total + 1 },
    { done: 0, total: 0 },
  )

const STATUS_ICON = { doing: CircleDot, done: CircleCheck, todo: CircleDashed }

/** The panel a column's header, cards and "add a card" sit in. */
const COLUMN_SURFACE = 'border border-transparent bg-muted dark:border-border dark:bg-sidebar'

const StatusColumn: React.FC<{
  canAddCards: boolean
  lookup: Lookup
  hasNewDraft?: boolean
  onAddCard: () => void
  onOpen: (task: BoardTask) => void // eslint-disable-line no-unused-vars
  onPin: (task: BoardTask) => void // eslint-disable-line no-unused-vars
  onSort: (sort: Sort) => void // eslint-disable-line no-unused-vars
  projectId: number
  showProgress: boolean
  sort: Sort
  status: TaskStatus
  tasks: BoardTask[]
}> = ({
  canAddCards,
  hasNewDraft,
  lookup,
  onAddCard,
  onOpen,
  onPin,
  onSort,
  projectId,
  showProgress,
  sort,
  status,
  tasks: all,
}) => {
  const { dir, locale, t } = useI18n()
  const [showArchived, setShowArchived] = useShowArchived(projectId, status)
  const { setNodeRef, isOver } = useDroppable({ id: columnKey(status) })

  const live = all.filter((task) => !task.archived)
  const archivedCount = all.length - live.length
  const tasks = useMemo(
    () => sortTasks(all, sort).filter((task) => showArchived || !task.archived),
    [all, showArchived, sort],
  )
  const StatusIcon = STATUS_ICON[status]
  const title = t(STATUS_LABEL[status])
  const { done, total } = progressOf(live)
  const pct = percentOf(done, total)
  const num = (n: number) => formatNumber(n, locale)

  const header = (
    <header className="flex min-h-9 shrink-0 items-center gap-2 ps-2">
      <StatusIcon
        aria-hidden
        className={cn(
          'size-4 shrink-0',
          status === 'done' ? 'text-success' : 'text-muted-foreground',
        )}
      />
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold leading-6" title={title}>
        {title}
        <span className="ms-2 font-normal text-muted-foreground tabular-nums">
          {num(live.length)}
        </span>
      </h2>
      {showProgress && total > 0 && (
        <span
          aria-label={t('board.column.progress')}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={pct}
          aria-valuetext={t('board.column.progressValue', { done, total })}
          className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums"
          role="progressbar"
          title={`${t('board.column.progress')}: ${t('board.column.progressValue', { done, total })}`}
        >
          <span aria-hidden className="h-1 w-12 overflow-hidden rounded-full bg-foreground/10">
            <span
              className="block h-full rounded-full bg-foreground/60"
              style={{ width: `${pct}%` }}
            />
          </span>
          {num(pct)}
          {locale === 'fa' ? '٪' : '%'}
        </span>
      )}
      <DropdownMenu dir={dir} modal={false}>
        <DropdownMenuTrigger
          aria-label={t('board.column.menu')}
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:bg-foreground/[0.06] focus-visible:outline-none"
          title={t('board.column.menu')}
        >
          <Ellipsis aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={() => setShowArchived(!showArchived)}>
            {showArchived ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {t(showArchived ? 'board.column.hideArchived' : 'board.column.showArchived')}
            {!showArchived && archivedCount > 0 && (
              <span className="ms-auto rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
                {num(archivedCount)}
              </span>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="flex items-center gap-1.5">
            <ArrowDownUp aria-hidden className="size-3.5" />
            {t('board.sort')}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup onValueChange={(value) => onSort(value as Sort)} value={sort}>
            {SORTS.map((value) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {t(SORT_LABEL[value])}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )

  return (
    <section
      ref={setNodeRef}
      aria-label={title}
      className={cn(
        'flex max-h-full w-[min(18.5rem,calc(100vw-3rem))] shrink-0 snap-start flex-col gap-1.5 rounded-2xl p-2 transition-shadow max-sm:w-[min(20.5rem,calc(100vw-3rem))]',
        COLUMN_SURFACE,
        isOver && 'ring-2 ring-ring/40',
      )}
    >
      {header}

      <SortableContext
        items={tasks.map((task) => taskKey(task.id))}
        strategy={verticalListSortingStrategy}
      >
        {/* `relative` keeps the cards' sr-only text inside the list; otherwise it overflows the board. */}
        <ol className="relative -mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-1 py-0.5 [scrollbar-width:thin]">
          {tasks.map((task) => (
            <SortableCard
              key={task.id}
              canDrag={canAddCards && !task.archived}
              lookup={lookup}
              onOpen={() => onOpen(task)}
              onPin={canAddCards && !task.archived ? () => onPin(task) : undefined}
              sort={sort}
              task={task}
            />
          ))}
        </ol>
      </SortableContext>

      {canAddCards && (
        <button
          data-shortcut="new"
          className="flex min-h-9 w-full shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
          onClick={onAddCard}
          type="button"
        >
          <Plus aria-hidden className="size-4" />
          {t('board.card.add')}
          {hasNewDraft && (
            <span className="rounded-full bg-amber-500/15 px-1.5 text-[0.65rem] font-medium text-amber-700 dark:text-amber-300">
              {t('draft.badge')}
            </span>
          )}
        </button>
      )}
    </section>
  )
}

type Columns = Record<TaskStatus, BoardTask[]>

const group = (tasks: BoardTask[]): Columns => ({
  doing: tasks.filter((x) => x.status === 'doing').sort(byPin),
  done: tasks.filter((x) => x.status === 'done').sort(byPin),
  todo: tasks.filter((x) => x.status === 'todo').sort(byPin),
})

/** A done card needs someone to answer for it: an assignee or an approver. */
const canBeDone = (task: BoardTask) => task.assignees.length > 0 || task.approvers.length > 0

/**
 * The project board: three fixed status columns (to do, doing, done), each with a completion
 * badge, a per-viewer card sort and a per-viewer "show archived". Every project member drags
 * cards within and between columns (saved as a new status + fractional order; reverted if the
 * server says no). Pinned cards head their column and are dragged among themselves only. There
 * are no user-made lists.
 */
export const Board: React.FC<{
  canAddCards: boolean
  isAdmin: boolean
  labels: BoardLabel[]
  meId: number
  members: BoardMember[]
  projectId: number
  tasks: BoardTask[]
}> = ({ canAddCards, isAdmin, labels, meId, members, projectId, tasks: allTasks }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [card, setCard] = useState<{ status: TaskStatus; task?: BoardTask } | null>(null)
  // `?card=<id>` (e.g. from the files page) opens that card once, then drops the param.
  useEffect(() => {
    const url = new URL(window.location.href)
    const wanted = Number(url.searchParams.get('card'))
    if (!wanted) return
    url.searchParams.delete('card')
    window.history.replaceState(window.history.state, '', url)
    const task = allTasks.find((x) => x.id === wanted)
    if (task) return setCard({ status: task.status, task })
    toast.info(t('project.files.cardMissing'))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [showProgress] = useShowProgress(projectId)

  const [columns, setColumns] = useState<Columns>(() => group(allTasks))
  useEffect(() => setColumns(group(allTasks)), [allTasks])

  const sortKeyOf = (status: TaskStatus) => `${projectId}:${status}`
  const [sorts, setSorts] = useState<Partial<Record<TaskStatus, Sort>>>({})
  useEffect(
    () => setSorts(Object.fromEntries(STATUSES.map((s) => [s, readSort(sortKeyOf(s))]))),
    [projectId], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const sortOf = (status: TaskStatus): Sort => sorts[status] ?? 'manual'

  const drafts = useCardDrafts(meId, projectId)
  const lookup = useMemo<Lookup>(
    () => ({
      drafts: drafts.tasks,
      labels: new Map(labels.map((l) => [l.id, l])),
      members: new Map(members.map((m) => [m.id, m])),
      projectId,
    }),
    [drafts.tasks, labels, members, projectId],
  )

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    // Space picks a card up and drops it; Enter is left for opening it.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { cancel: ['Escape'], end: ['Space', 'Enter', 'Tab'], start: ['Space'] },
    }),
  )
  const [dragging, setDragging] = useState<BoardTask | null>(null)
  const origin = useRef<{ columns: Columns; status: TaskStatus } | null>(null)
  // A drop over the card it started from also fires a click; don't open the form for it.
  const lastDragEnd = useRef(0)
  const scroller = useRef<HTMLDivElement>(null)
  // The page itself never scrolls: the columns fill what is left of the window
  // and scroll on their own. `tb-board-lock` (globals.css) holds the page still.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const root = document.documentElement
    root.classList.add('tb-board-lock')
    const fit = () => {
      // A phone turned sideways may arrive scrolled; the locked page could not scroll back.
      window.scrollTo(0, 0)
      // The laid-out top, not the drawn one: the page slides with a transform while the title
      // row folds (`setFolded`), and the lists take their final height from the start.
      let top = 0
      for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null)
        top += node.offsetTop
      // Phones keep the tab bar and its + button clear below the lists.
      const reserve =
        window.innerWidth >= 1024 ? '1.5rem' : '5.25rem - env(safe-area-inset-bottom, 0px)'
      // The box's own height, not a variable its cards inherit: changing one of those restyles
      // every card. Its 1rem bottom padding leaves the columns (`max-h-full`) that much less.
      el.style.height = `max(15rem, calc(100dvh - ${top}px - ${reserve}))`
    }
    fit()
    window.addEventListener('resize', fit)
    const ro = new ResizeObserver(fit)
    ro.observe(el.closest('main') ?? document.body)
    // The lists grow as the title row folds away, in one step (`setFolded`).
    const head = document.querySelector('.tb-project-head')
    if (head) ro.observe(head)
    return () => {
      window.removeEventListener('resize', fit)
      ro.disconnect()
      root.classList.remove('tb-board-lock')
    }
  }, [])

  // Phones: panned to a column whose list is already scrolled down, the title row folds. Panning
  // never opens it again: a short column would bring it back after every swipe. It opens from a
  // list scrolled back to its top or pulled down there, or from the mark in the tab row
  // (`ProjectNav`).
  const onBoardPan = ({ currentTarget, target }: React.UIEvent<HTMLDivElement>) => {
    if (target !== currentTarget) return
    const box = currentTarget.getBoundingClientRect()
    const middle = box.left + box.width / 2
    const column = [...currentTarget.children].find((child) => {
      const { left, right } = child.getBoundingClientRect()
      return left <= middle && right >= middle
    })
    const list = column?.querySelector('ol')
    if (!list) return
    if (list.scrollTop > 8 && list.scrollHeight - list.clientHeight > 64) setFolded(true)
  }

  const taskIdOf = (key: number | string) => Number(String(key).slice(2))
  const columnOf = (key: number | string, cols: Columns = columns): null | TaskStatus => {
    const k = String(key)
    if (k.startsWith('s-')) return k.slice(2) as TaskStatus
    const id = taskIdOf(k)
    for (const status of STATUSES) if (cols[status].some((task) => task.id === id)) return status
    return null
  }

  const onDragStart = ({ active: a }: DragStartEvent) => {
    const status = columnOf(a.id)
    if (status === null) return
    origin.current = { columns, status }
    setDragging(columns[status].find((task) => task.id === taskIdOf(a.id)) ?? null)
  }

  // Moving into another column happens while hovering, so that column makes room for the card.
  const onDragOver = ({ active: a, over }: DragOverEvent) => {
    if (!over) return
    setColumns((prev) => {
      const from = columnOf(a.id, prev)
      const to = columnOf(over.id, prev)
      if (from === null || to === null || from === to) return prev
      const id = taskIdOf(a.id)
      const task = prev[from].find((x) => x.id === id)
      if (!task) return prev
      const target = prev[to].filter((x) => x.id !== id)
      const overIndex = String(over.id).startsWith('t-')
        ? target.findIndex((x) => x.id === taskIdOf(over.id))
        : -1
      const index = overIndex < 0 ? target.length : overIndex
      return {
        ...prev,
        [from]: prev[from].filter((x) => x.id !== id),
        [to]: insertInGroup(target, task, index),
      }
    })
  }

  const onDragEnd = async ({ active: a, over }: DragEndEvent) => {
    lastDragEnd.current = Date.now()
    const start = origin.current
    origin.current = null
    setDragging(null)
    if (!start) return
    if (!over) {
      setColumns(start.columns)
      return
    }
    const to = columnOf(a.id)
    if (to === null) return
    const id = taskIdOf(a.id)
    let tasks = columns[to]
    const moved = to !== start.status
    const card = tasks.find((x) => x.id === id)
    if (moved && to === 'done' && card && !canBeDone(card)) {
      setColumns(start.columns)
      toast.info(t('card.doneNeedsAssignee'))
      return
    }

    if (!card) return
    // Pins keep a manual order even in a column sorted by date.
    if (sortOf(to) === 'manual' || card.pinned) {
      const from = tasks.findIndex((x) => x.id === id)
      const overIndex = String(over.id).startsWith('t-')
        ? tasks.findIndex((x) => x.id === taskIdOf(over.id))
        : -1
      if (overIndex >= 0 && overIndex !== from) {
        // Dropped past the edge of its group: it stops at the edge.
        const at = arrayMove(tasks, from, overIndex).findIndex((x) => x.id === id)
        tasks = insertInGroup(
          tasks.filter((x) => x.id !== id),
          card,
          at,
        )
        if (!moved && tasks.findIndex((x) => x.id === id) === from) return
      } else if (!moved) return
    } else {
      // A column sorted by date has no manual position to drop into: the card joins at the end.
      if (!moved) return
      tasks = [...tasks.filter((x) => x.id !== id), tasks.find((x) => x.id === id)!]
    }

    const index = tasks.findIndex((x) => x.id === id)
    const order = keyInGroup(tasks, index)
    tasks = tasks.map((x) =>
      x.id === id ? { ...x, completed: to === 'done', order, status: to } : x,
    )
    setColumns((prev) => ({ ...prev, [to]: tasks }))

    try {
      await api(
        `tasks/${id}`,
        'PATCH',
        moved ? { order, status: to } : { order },
        t('common.error'),
      )
      router.refresh()
    } catch (err) {
      setColumns(start.columns)
      toast.error(err instanceof Error && err.message ? err.message : t('card.moveDenied'))
    }
  }

  /** Pins a card at the end of its column's pins, or unpins it to the top of the other cards. */
  const togglePin = async (task: BoardTask) => {
    if (!canAddCards) return
    const before = columns
    const rest = columns[task.status].filter((x) => x.id !== task.id)
    const pins = rest.filter((x) => x.pinned)
    const others = rest.filter((x) => !x.pinned)
    const pinned = !task.pinned
    const order = pinned
      ? keyBetween(pins.at(-1)?.order ?? null, null)
      : keyBetween(null, others[0]?.order ?? null)
    const next = { ...task, order, pinned }
    setColumns((prev) => ({ ...prev, [task.status]: [...pins, next, ...others] }))
    try {
      await api(`tasks/${task.id}`, 'PATCH', { order, pinned }, t('common.error'))
      router.refresh()
    } catch (err) {
      setColumns(before)
      toast.error(err instanceof Error ? err.message : t('common.error'))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!canAddCards && <p className="text-sm text-muted-foreground">{t('board.readOnly')}</p>}

      <DndContext
        collisionDetection={closestCorners}
        onDragCancel={() => {
          lastDragEnd.current = Date.now()
          if (origin.current) setColumns(origin.current.columns)
          origin.current = null
          setDragging(null)
        }}
        onDragEnd={onDragEnd}
        onDragOver={onDragOver}
        onDragStart={onDragStart}
        sensors={sensors}
      >
        <div
          ref={scroller}
          data-sideways
          onScroll={onBoardPan}
          className="tb-rise -mx-4 flex snap-x items-start gap-3 scroll-px-4 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 pb-4 max-lg:-mb-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:scroll-px-6 sm:px-6"
        >
          {STATUSES.map((status) => (
            <StatusColumn
              key={status}
              canAddCards={canAddCards}
              lookup={lookup}
              hasNewDraft={drafts.hasNew}
              onAddCard={() => setCard({ status })}
              onOpen={(task) => {
                if (Date.now() - lastDragEnd.current > 250) setCard({ status: task.status, task })
              }}
              onSort={(sort) => {
                setSorts((all) => ({ ...all, [status]: sort }))
                writeSort(sortKeyOf(status), sort)
              }}
              onPin={togglePin}
              projectId={projectId}
              showProgress={showProgress}
              sort={sortOf(status)}
              status={status}
              tasks={columns[status]}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {dragging && (
            <CardFace lookup={lookup} overlay sort={sortOf(dragging.status)} task={dragging} />
          )}
        </DragOverlay>
      </DndContext>

      {card && (
        <CardDialog
          key={card.task?.id ?? `new-${card.status}`}
          canEdit={canAddCards}
          isAdmin={isAdmin}
          labels={labels}
          meId={meId}
          members={members}
          onOpenChange={(open) => !open && setCard(null)}
          projectId={projectId}
          status={card.status}
          taskId={card.task?.id}
        />
      )}
    </div>
  )
}
