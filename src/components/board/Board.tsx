'use client'

import {
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  CalendarClock,
  ChevronDown,
  CircleCheck,
  Circle,
  Columns3,
  ListChecks,
  Paperclip,
  EllipsisVertical,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Tag,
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
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Avatar } from '@/components/shell/Avatar'
import { COLORS, ColorPicker } from '@/components/shell/CreateDialogs'
import { percentOf } from '@/components/shell/ProgressBar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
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
import { Label } from '@/components/ui/label'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { byOrder } from '@/lib/order'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { useShowDone, useShowProgress } from './boardPrefs'
import { type BoardLabel, type BoardMember, CardDialog } from './CardDialog'
import { dueLabel } from './DuePicker'
import { type Priority, PRIORITY_LABEL } from './priority'
import { PriorityFlag } from './PriorityBadge'

export type BoardTask = {
  assignees: number[]
  /** How many files are attached to the card. */
  attachments: number
  checklist: { done: number; total: number }
  completed: boolean
  createdAt: string
  dueDate: null | string
  id: number
  labels: number[]
  order: string
  priority: Priority
  title: string
  updatedAt: string
}

export type BoardList = {
  archived: boolean
  color: null | string
  id: number
  tasks: BoardTask[]
  title: string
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

const sortTasks = (tasks: BoardTask[], sort: Sort) => {
  if (sort === 'manual') return [...tasks].sort(byOrder)
  const [field, dir] = sort.split('-') as ['created' | 'updated', 'asc' | 'desc']
  const key = field === 'created' ? 'createdAt' : 'updatedAt'
  const sign = dir === 'asc' ? 1 : -1
  return [...tasks].sort((a, b) => sign * (Date.parse(a[key]) - Date.parse(b[key])))
}

/** Card sort is a per-viewer preference, so members and viewers can sort too. */
const SORT_KEY = (listId: number) => `taskban:list-sort:${listId}`
const readSort = (listId: number): Sort => {
  try {
    const value = window.localStorage.getItem(SORT_KEY(listId))
    return SORTS.includes(value as Sort) ? (value as Sort) : 'manual'
  } catch {
    return 'manual'
  }
}
const writeSort = (listId: number, sort: Sort) => {
  try {
    window.localStorage.setItem(SORT_KEY(listId), sort)
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
}

const listColor = (color: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'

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

/** Create (no `list`) or edit a list's name and colour. */
const ListDialog: React.FC<{
  list?: BoardList
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  projectId: number
}> = ({ list, onOpenChange, open, projectId }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [title, setTitle] = useState(list?.title ?? '')
  const [color, setColor] = useState(list?.color ?? COLORS[0]!)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    if (!open) return
    setTitle(list?.title ?? '')
    setColor(list?.color ?? COLORS[0]!)
    setError(null)
  }, [open, list])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!title.trim() || pending) return
    setPending(true)
    setError(null)
    try {
      if (list)
        await api(`lists/${list.id}`, 'PATCH', { color, title: title.trim() }, t('common.error'))
      else
        await api(
          'lists',
          'POST',
          { color, project: projectId, title: title.trim() },
          t('common.error'),
        )
      toast.success(t(list ? 'board.list.saved' : 'board.list.created'))
      onOpenChange(false)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <span className="mb-1 grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Columns3 aria-hidden className="size-5" />
          </span>
          <DialogTitle className="text-start">
            {t(list ? 'board.list.edit' : 'board.list.create')}
          </DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="list-title">{t('board.list.name')}</Label>
            <Input
              autoFocus
              className="h-11 rounded-xl text-base"
              id="list-title"
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('board.list.namePlaceholder')}
              value={title}
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground/80">{t('board.list.color')}</span>
            <ColorPicker onChange={setColor} value={color} />
          </div>
          {error && (
            <p
              className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              className="h-11 rounded-xl"
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              {t('common.cancel')}
            </Button>
            <Button
              className="h-11 rounded-xl px-5"
              disabled={!title.trim() || pending}
              type="submit"
            >
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {pending ? t('common.saving') : t(list ? 'common.save' : 'board.list.create')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const taskKey = (id: number) => `t-${id}`
const listKey = (id: number) => `l-${id}`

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

type Lookup = { labels: Map<number, BoardLabel>; members: Map<number, BoardMember> }

/** The card face, shared by the list and the floating copy while dragging. */
const CardFace: React.FC<{
  canTick?: boolean
  lookup: Lookup
  onToggle?: () => void
  overlay?: boolean
  sort: Sort
  task: BoardTask
}> = ({ canTick, lookup, onToggle, overlay, sort, task }) => {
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

  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors',
        overlay
          ? 'rotate-2 cursor-grabbing border-primary/40 shadow-xl'
          : 'hover:border-primary/30',
        task.completed && !overlay && 'opacity-70',
      )}
    >
      <p className="flex items-start gap-2 text-sm font-medium leading-6">
        <button
          aria-label={t(task.completed ? 'card.markOpen' : 'card.markDone')}
          aria-pressed={task.completed}
          className={cn(
            'group/tick -m-1.5 mt-[-0.125rem] grid size-7 shrink-0 place-items-center rounded-full transition-colors',
            canTick ? 'cursor-pointer hover:bg-emerald-500/10' : 'cursor-not-allowed',
          )}
          disabled={!onToggle}
          onClick={(e) => {
            e.stopPropagation()
            onToggle?.()
          }}
          // Keep the press on the circle from starting a card drag.
          onKeyDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          title={t(
            canTick ? (task.completed ? 'card.markOpen' : 'card.markDone') : 'card.tickDenied',
          )}
          type="button"
        >
          {task.completed ? (
            <CircleCheck aria-hidden className="size-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <>
              <Circle
                aria-hidden
                className={cn(
                  'size-4 text-muted-foreground/60',
                  canTick && 'group-hover/tick:hidden',
                )}
              />
              <CircleCheck
                aria-hidden
                className="hidden size-4 text-emerald-600/70 group-hover/tick:block dark:text-emerald-400/70"
              />
            </>
          )}
        </button>
        {/* Every card has a priority: a coloured flag before the title. */}
        <PriorityFlag
          label={`${t('ptasks.priority')}: ${t(PRIORITY_LABEL[task.priority])}`}
          priority={task.priority}
        />
        <span
          className={cn(
            'min-w-0 [overflow-wrap:anywhere]',
            task.completed && 'line-through decoration-foreground/30',
          )}
        >
          {task.title}
        </span>
        {people.length > 0 && (
          <span className="ms-auto flex shrink-0 -space-x-1.5 pt-0.5 rtl:space-x-reverse">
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
        )}
      </p>
      {(dueText || task.checklist.total > 0 || task.attachments > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 ps-6 text-xs text-muted-foreground">
          {dueText && (
            <span
              className={cn(
                'flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium',
                overdue ? 'bg-destructive/10 text-destructive' : 'bg-muted',
              )}
            >
              <CalendarClock aria-hidden className="size-3.5" />
              <time dateTime={task.dueDate!}>{dueText}</time>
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
        </div>
      )}
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1 ps-6">
          {labels.map((l) => (
            <span
              key={l.id}
              className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] font-bold text-white"
              style={{ background: l.color }}
            >
              <Tag aria-hidden className="size-3 shrink-0" />
              {l.name}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

const SortableCard: React.FC<{
  canDrag: boolean
  canTick: boolean
  lookup: Lookup
  onOpen: () => void
  onToggle: () => void
  sort: Sort
  task: BoardTask
}> = ({ canDrag, canTick, lookup, onOpen, onToggle, sort, task }) => {
  const { t } = useI18n()
  const { attributes, isDragging, listeners, setNodeRef, transform, transition } = useSortable({
    disabled: !canDrag,
    id: taskKey(task.id),
  })
  return (
    <li
      ref={setNodeRef}
      className={cn(
        'cursor-pointer touch-manipulation outline-none',
        canDrag && 'active:cursor-grabbing',
        isDragging && 'opacity-40',
      )}
      onClick={onOpen}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      title={canDrag ? t('card.dragHint') : undefined}
      {...attributes}
      {...listeners}
    >
      <CardFace canTick={canTick} lookup={lookup} onToggle={onToggle} sort={sort} task={task} />
    </li>
  )
}

const ListColumn: React.FC<{
  canAddCards: boolean
  canManage: boolean
  isLastActive: boolean
  list: BoardList
  lookup: Lookup
  meId: number
  onAddCard: () => void
  onEdit: () => void
  onSort: (sort: Sort) => void // eslint-disable-line no-unused-vars
  onOpen: (task: BoardTask) => void // eslint-disable-line no-unused-vars
  onToggle: (task: BoardTask) => void // eslint-disable-line no-unused-vars
  showProgress: boolean
  sort: Sort
  tasks: BoardTask[]
}> = ({
  canAddCards,
  canManage,
  isLastActive,
  list,
  lookup,
  meId,
  onAddCard,
  onEdit,
  onOpen,
  onSort,
  onToggle,
  showProgress,
  sort,
  tasks: all,
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const [archiving, setArchiving] = useState(false)
  const [showDone, setShowDone] = useShowDone(list.id)
  const { setNodeRef, isOver } = useDroppable({ id: listKey(list.id) })

  const done = all.filter((task) => task.completed).length
  const total = all.length
  // The list's sort rule applies to the whole list; hiding done cards only filters it.
  const tasks = useMemo(
    () => sortTasks(all, sort).filter((task) => showDone || !task.completed),
    [all, showDone, sort],
  )
  const color = listColor(list.color)
  const pct = percentOf(done, total)
  const num = (n: number) => formatNumber(n, locale)

  const archive = async () => {
    if (isLastActive) {
      toast.info(t('board.list.lastActive'))
      return
    }
    setArchiving(true)
    try {
      await api(`lists/${list.id}`, 'PATCH', { archived: true }, t('common.error'))
      toast.success(t('board.list.archived'))
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setArchiving(false)
    }
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={list.title}
      className="flex max-h-[calc(100dvh-13rem)] w-[min(20.5rem,calc(100vw-3rem))] shrink-0 snap-start flex-col gap-2"
    >
      <header
        className="flex min-h-11 items-center gap-1 rounded-xl ps-3 pe-1 text-white shadow-sm"
        style={{
          background: `linear-gradient(135deg, color-mix(in oklch, ${color} 88%, white), ${color})`,
        }}
      >
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold leading-6" title={list.title}>
          {list.title}
          {/* Open cards only: done ones are hidden by default, so they are not counted here. */}
          <span className="ms-1 font-semibold opacity-85 tabular-nums">({num(total - done)})</span>
        </h2>
        {showProgress && (
          <span
            aria-label={t('board.list.progress')}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={pct}
            aria-valuetext={t('board.list.progressValue', { done, total })}
            className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-black/15 ps-1 pe-2 text-xs font-bold tabular-nums"
            role="progressbar"
            title={`${t('board.list.progress')}: ${t('board.list.progressValue', { done, total })}`}
          >
            <span
              aria-hidden
              className="grid size-5 place-items-center rounded-full"
              style={{
                background: `conic-gradient(white ${pct * 3.6}deg, rgb(255 255 255 / 0.3) 0)`,
              }}
            >
              <span className="size-3 rounded-full" style={{ background: color }} />
            </span>
            {num(pct)}
            {locale === 'fa' ? '٪' : '%'}
          </span>
        )}
        {archiving && <Loader2 aria-hidden className="size-4 animate-spin" />}
        <DropdownMenu dir={dir} modal={false}>
          <DropdownMenuTrigger
            aria-label={t('board.list.menu')}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-white/90 transition-colors hover:bg-white/15 focus-visible:bg-white/20 focus-visible:outline-none"
            title={t('board.list.menu')}
          >
            <EllipsisVertical aria-hidden className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onSelect={() => setShowDone(!showDone)}>
              {showDone ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              {t(showDone ? 'board.list.hideDone' : 'board.list.showDone')}
              {!showDone && done > 0 && (
                <span className="ms-auto rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
                  {num(done)}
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
            {canManage && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil aria-hidden />
                  {t('board.list.edit')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  // Kept enabled for the last list, so choosing it says why it cannot go.
                  className={cn(isLastActive && 'opacity-50')}
                  disabled={archiving}
                  onSelect={archive}
                  variant="destructive"
                >
                  <Archive aria-hidden />
                  {t('board.list.archive')}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <SortableContext
        items={tasks.map((task) => taskKey(task.id))}
        strategy={verticalListSortingStrategy}
      >
        <ol
          className={cn(
            '-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-xl px-1 py-0.5 transition-colors [scrollbar-width:thin]',
            isOver && 'bg-primary/5',
            // Empty: no space of its own, so the add button lines up with other lists' first card.
            tasks.length === 0 && '-mb-1.5 py-0',
          )}
        >
          {tasks.map((task) => (
            <SortableCard
              key={task.id}
              // Same rule as the server: project admins, or members on cards assigned to them.
              canDrag={canManage || (canAddCards && task.assignees.includes(meId))}
              lookup={lookup}
              sort={sort}
              // Only a card's assignees may tick it (server rule, even for project admins).
              canTick={task.assignees.includes(meId)}
              onOpen={() => onOpen(task)}
              onToggle={() => onToggle(task)}
              task={task}
            />
          ))}
        </ol>
      </SortableContext>

      {canAddCards && (
        <button
          className="flex min-h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border bg-muted/40 px-2 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
          onClick={onAddCard}
          type="button"
        >
          <Plus aria-hidden className="size-4" />
          {t('board.card.add')}
        </button>
      )}
    </section>
  )
}

const ArchivedLists: React.FC<{ canManage: boolean; lists: BoardList[] }> = ({
  canManage,
  lists,
}) => {
  const { t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pendingId, setPendingId] = useState<null | number>(null)

  const restore = async (list: BoardList) => {
    setPendingId(list.id)
    try {
      await api(`lists/${list.id}`, 'PATCH', { archived: false }, t('common.error'))
      toast.success(t('board.list.restored'))
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setPendingId(null)
    }
  }

  return (
    <section className="rounded-3xl border bg-card">
      <button
        aria-expanded={open}
        className="flex min-h-12 w-full cursor-pointer items-center gap-2 px-4 text-sm font-semibold"
        onClick={() => setOpen(!open)}
        type="button"
      >
        <Archive aria-hidden className="size-4 text-muted-foreground" />
        <span className="flex-1 text-start">{t('board.archivedLists', { n: lists.length })}</span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <ul className="flex flex-col divide-y border-t">
          {lists.map((list) => (
            <li key={list.id} className="flex items-center gap-3 px-4 py-2.5">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: listColor(list.color) }}
              />
              <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{list.title}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {t('board.list.progressValue', {
                  done: list.tasks.filter((task) => task.completed).length,
                  total: list.tasks.length,
                })}
              </span>
              {canManage && (
                <Button
                  className="h-9 rounded-lg"
                  disabled={pendingId === list.id}
                  onClick={() => restore(list)}
                  size="sm"
                  variant="outline"
                >
                  {pendingId === list.id ? (
                    <Loader2 aria-hidden className="size-4 animate-spin" />
                  ) : (
                    <ArchiveRestore aria-hidden className="size-4" />
                  )}
                  {t('board.list.restore')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

type Columns = Record<number, BoardTask[]>

/**
 * The project board: its active lists side by side, each with a completion badge and a per-viewer
 * card sort. Cards are dragged within and between lists (saved as a new list + fractional order;
 * reverted if the server says no). Project admins add, rename, recolour, archive and restore
 * lists; a board always keeps one active list (enforced by the server as well).
 */
export const Board: React.FC<{
  canAddCards: boolean
  canManageLists: boolean
  labels: BoardLabel[]
  lists: BoardList[]
  meId: number
  members: BoardMember[]
  projectId: number
}> = ({ canAddCards, canManageLists, labels, lists, meId, members, projectId }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [dialog, setDialog] = useState<{ list?: BoardList; open: boolean }>({ open: false })
  const [card, setCard] = useState<{ list: BoardList; task?: BoardTask } | null>(null)
  // `?card=<id>` (e.g. from the files page) opens that card once, then drops the param.
  useEffect(() => {
    const url = new URL(window.location.href)
    const wanted = Number(url.searchParams.get('card'))
    if (!wanted) return
    url.searchParams.delete('card')
    window.history.replaceState(window.history.state, '', url)
    for (const list of lists) {
      const task = list.tasks.find((x) => x.id === wanted)
      if (task) return setCard({ list, task })
    }
    toast.info(t('project.files.cardMissing'))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [showProgress] = useShowProgress(projectId)
  const active = useMemo(() => lists.filter((list) => !list.archived), [lists])
  const archived = lists.filter((list) => list.archived)

  const fromProps = (): Columns =>
    Object.fromEntries(active.map((list) => [list.id, [...list.tasks].sort(byOrder)]))
  const [columns, setColumns] = useState<Columns>(fromProps)
  useEffect(() => setColumns(fromProps()), [active]) // eslint-disable-line react-hooks/exhaustive-deps

  const [sorts, setSorts] = useState<Record<number, Sort>>({})
  useEffect(
    () => setSorts(Object.fromEntries(active.map((list) => [list.id, readSort(list.id)]))),
    [active],
  )
  const sortOf = (listId: number): Sort => sorts[listId] ?? 'manual'

  const lookup = useMemo<Lookup>(
    () => ({
      labels: new Map(labels.map((l) => [l.id, l])),
      members: new Map(members.map((m) => [m.id, m])),
    }),
    [labels, members],
  )

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const [dragging, setDragging] = useState<BoardTask | null>(null)
  const origin = useRef<{ columns: Columns; listId: number } | null>(null)
  // A drop over the card it started from also fires a click; don't open the form for it.
  const lastDragEnd = useRef(0)

  const taskIdOf = (key: number | string) => Number(String(key).slice(2))
  const listOf = (key: number | string, cols: Columns = columns): null | number => {
    const k = String(key)
    if (k.startsWith('l-')) return Number(k.slice(2))
    const id = taskIdOf(k)
    for (const [listId, tasks] of Object.entries(cols))
      if (tasks.some((task) => task.id === id)) return Number(listId)
    return null
  }

  const onDragStart = ({ active: a }: DragStartEvent) => {
    const listId = listOf(a.id)
    if (listId === null) return
    origin.current = { columns, listId }
    setDragging(columns[listId]!.find((task) => task.id === taskIdOf(a.id)) ?? null)
  }

  // Moving into another list happens while hovering, so that list makes room for the card.
  const onDragOver = ({ active: a, over }: DragOverEvent) => {
    if (!over) return
    setColumns((prev) => {
      const from = listOf(a.id, prev)
      const to = listOf(over.id, prev)
      if (from === null || to === null || from === to) return prev
      const id = taskIdOf(a.id)
      const task = prev[from]!.find((x) => x.id === id)
      if (!task) return prev
      const target = prev[to]!.filter((x) => x.id !== id)
      const overIndex = String(over.id).startsWith('t-')
        ? target.findIndex((x) => x.id === taskIdOf(over.id))
        : -1
      const index = overIndex < 0 ? target.length : overIndex
      return {
        ...prev,
        [from]: prev[from]!.filter((x) => x.id !== id),
        [to]: [...target.slice(0, index), task, ...target.slice(index)],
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
    const to = listOf(a.id)
    if (to === null) return
    const id = taskIdOf(a.id)
    let tasks = columns[to]!
    const sort = sortOf(to)
    const moved = to !== start.listId

    if (sort === 'manual') {
      const from = tasks.findIndex((x) => x.id === id)
      const overIndex = String(over.id).startsWith('t-')
        ? tasks.findIndex((x) => x.id === taskIdOf(over.id))
        : -1
      if (overIndex >= 0 && overIndex !== from) tasks = arrayMove(tasks, from, overIndex)
      else if (!moved) return
    } else {
      // A list sorted by date has no manual position to drop into: the card joins at the end.
      if (!moved) return
      tasks = [...tasks.filter((x) => x.id !== id), tasks.find((x) => x.id === id)!]
    }

    const index = tasks.findIndex((x) => x.id === id)
    const order = keyBetween(tasks[index - 1]?.order ?? null, tasks[index + 1]?.order ?? null)
    tasks = tasks.map((x) => (x.id === id ? { ...x, order } : x))
    setColumns((prev) => ({ ...prev, [to]: tasks }))

    try {
      await api(`tasks/${id}`, 'PATCH', moved ? { list: to, order } : { order }, t('common.error'))
      router.refresh()
    } catch {
      setColumns(start.columns)
      toast.error(t('card.moveDenied'))
    }
  }

  const toggleDone = async (task: BoardTask) => {
    if (!task.assignees.includes(meId)) {
      toast.info(t('card.tickDenied'))
      return
    }
    const flip = (completed: boolean) =>
      setColumns((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([listId, tasks]) => [
            listId,
            tasks.map((x) => (x.id === task.id ? { ...x, completed } : x)),
          ]),
        ),
      )
    flip(!task.completed)
    try {
      await api(`tasks/${task.id}`, 'PATCH', { completed: !task.completed }, t('common.error'))
      if (!task.completed) toast.success(t('card.ticked'))
      router.refresh()
    } catch (err) {
      flip(task.completed)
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
        <div className="tb-rise -mx-4 flex snap-x items-start gap-3 scroll-px-4 overflow-x-auto px-4 pb-4 [scrollbar-width:thin] sm:-mx-6 sm:scroll-px-6 sm:px-6">
          {active.map((list) => (
            <ListColumn
              key={list.id}
              canAddCards={canAddCards}
              canManage={canManageLists}
              isLastActive={active.length === 1}
              list={list}
              lookup={lookup}
              meId={meId}
              onAddCard={() => setCard({ list })}
              onEdit={() => setDialog({ list, open: true })}
              onOpen={(task) => {
                if (Date.now() - lastDragEnd.current > 250) setCard({ list, task })
              }}
              onToggle={toggleDone}
              onSort={(sort) => {
                setSorts((all) => ({ ...all, [list.id]: sort }))
                writeSort(list.id, sort)
              }}
              showProgress={showProgress}
              sort={sortOf(list.id)}
              tasks={columns[list.id] ?? []}
            />
          ))}
          {canManageLists && (
            <button
              className="flex min-h-11 w-[min(20.5rem,calc(100vw-3rem))] shrink-0 cursor-pointer snap-start items-center gap-2 rounded-xl border border-dashed bg-muted/30 px-3 text-sm font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
              onClick={() => setDialog({ open: true })}
              type="button"
            >
              <Plus aria-hidden className="size-4" />
              {t('board.addList')}
            </button>
          )}
        </div>
        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {dragging && (
            <CardFace
              lookup={lookup}
              overlay
              sort={sortOf(listOf(taskKey(dragging.id)) ?? 0)}
              task={dragging}
            />
          )}
        </DragOverlay>
      </DndContext>

      {archived.length > 0 && <ArchivedLists canManage={canManageLists} lists={archived} />}

      <ListDialog
        list={dialog.list}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        open={dialog.open}
        projectId={projectId}
      />
      {card && (
        <CardDialog
          key={card.task?.id ?? `new-${card.list.id}`}
          // Same rule as the server: project admins, or members on cards assigned to them.
          canEdit={
            card.task
              ? canManageLists || (canAddCards && card.task.assignees.includes(meId))
              : canAddCards
          }
          canTick={Boolean(card.task?.assignees.includes(meId))}
          labels={labels}
          list={{ color: listColor(card.list.color), id: card.list.id, title: card.list.title }}
          meId={meId}
          members={members}
          onOpenChange={(open) => !open && setCard(null)}
          projectId={projectId}
          taskId={card.task?.id}
        />
      )}
    </div>
  )
}
