'use client'

import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  BadgeCheck,
  Check,
  ChevronDown,
  CircleDot,
  Ellipsis,
  ExternalLink,
  ImageIcon,
  Flag,
  Gauge,
  History,
  Link2,
  ListChecks,
  Loader2,
  Paperclip,
  Pencil,
  PencilLine,
  Pin,
  PinOff,
  Plus,
  Save,
  TextAlignStart,
  Trash2,
  UploadCloud,
  UserRoundCheck,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import {
  type CardDestination,
  cardDestinations,
  moveTask,
  type ProjectCard,
  projectCards,
} from '@/app/(app)/cardActions'
import { Avatar } from '@/components/shell/Avatar'
import { ProjectAvatar, ProjectLabel } from '@/components/shell/ProjectAvatar'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { LinkPreviews } from '@/components/links/LinkPreviews'
import {
  Dialog,
  DIALOG_FLUSH,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatNumber } from '@/lib/i18n/messages'
import type { Locale } from '@/lib/i18n/digits'
import { timeAgo } from '@/lib/i18n/relative'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { type CardDraft, draftKey, readDraft, removeDraft, writeDraft } from './cardDrafts'
import {
  COMPOSER_ATTR,
  type CommentDraft,
  commentDraftEmpty,
  EMPTY_COMMENT,
  TaskComments,
} from './comments/TaskComments'
import { DuePicker } from './DuePicker'
import { SeriesStrip } from './SeriesStrip'
import {
  makeTaskRecurring,
  seriesInfo,
  stopSeries,
  updateTaskSeries,
  type SeriesInfo,
} from '@/app/(app)/seriesActions'
import { trashTask } from '@/app/(app)/taskTrashActions'
import { ScopeChoice } from '@/components/calendar/ReminderDialog'
import { sameRule, type Recurrence } from '@/lib/recurrence'
import { LabelIcon, ProjectIcon } from './entityIcons'
import { LabelPicker } from './LabelPicker'
import { TaskHistoryDialog } from './TaskHistory'
import {
  asPriority,
  type Priority,
  PRIORITIES,
  PRIORITY_CHIP,
  PRIORITY_FLAG,
  PRIORITY_LABEL,
} from './priority'
import {
  asDifficulty,
  type Difficulty,
  DIFFICULTIES,
  DIFFICULTY_CHIP,
  DIFFICULTY_LABEL,
} from './difficulty'
import { FileBadge } from './fileKind'
import { type Attachment, baseName } from './mediaUpload'
import { asStatus, STATUS_COLOR, STATUS_LABEL, STATUSES, type TaskStatus } from './status'

export type BoardMember = {
  avatarUrl: null | string
  display: string
  id: number
  name: null | string
}
export type BoardLabel = { color: string; createdBy?: null | number; id: number; name: string }

type Item = { done: boolean; id?: string; key: number; text: string }
type Uploading = { key: number; name: string }

/** "Added 8 minutes ago" for a fresh file, a date and time for an older one. */
const addedLabel = (iso: string, locale: Locale) => {
  const at = new Date(iso)
  if (Date.now() - at.getTime() < 24 * 3600 * 1000) return timeAgo(iso, locale)
  return at.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

/** The name under an attachment: text with a pencil, or an input while renaming. */
const AttachmentName: React.FC<{
  editing: boolean
  name: string
  onEdit: (editing: boolean) => void // eslint-disable-line no-unused-vars
  onRename: (name: string) => void // eslint-disable-line no-unused-vars
  readOnly: boolean
}> = ({ editing, name, onEdit, onRename, readOnly }) => {
  const { t } = useI18n()
  const [draft, setDraft] = useState(name)
  useEffect(() => {
    if (editing) setDraft(name)
  }, [editing, name])
  const save = () => {
    const next = draft.trim()
    if (next && next !== name) onRename(next)
    onEdit(false)
  }
  if (editing)
    return (
      <input
        aria-label={t('card.attach.name')}
        autoFocus
        className="h-8 w-full rounded-lg border border-primary/40 bg-background px-2 text-xs font-medium outline-none focus:ring-2 focus:ring-primary/20"
        dir="auto"
        maxLength={120}
        onBlur={save}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          // Keep Enter from submitting the card and Escape from reaching the dialog.
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            save()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onEdit(false)
          }
        }}
        placeholder={t('card.attach.name')}
        value={draft}
      />
    )
  return (
    <div className="flex min-w-0 flex-1">
      <p
        className="min-w-0 flex-1 truncate text-sm leading-5 font-semibold"
        dir="auto"
        title={name}
      >
        {name}
      </p>
    </div>
  )
}

type LexicalNode = { children?: LexicalNode[]; text?: string }

/** Plain text → the Lexical rich-text document Payload stores (one paragraph per line). */
const toRichText = (text: string) => ({
  root: {
    type: 'root',
    direction: null,
    format: '',
    indent: 0,
    version: 1,
    children: text.split('\n').map((line) => ({
      type: 'paragraph',
      direction: null,
      format: '',
      indent: 0,
      textFormat: 0,
      version: 1,
      children: line
        ? [
            {
              type: 'text',
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
              text: line,
              version: 1,
            },
          ]
        : [],
    })),
  },
})

/** Lexical document → plain text, one line per block. */
const fromRichText = (doc: unknown) => {
  const root = (doc as { root?: LexicalNode } | null)?.root
  const flat = (node: LexicalNode): string => node.text ?? (node.children ?? []).map(flat).join('')
  return (root?.children ?? []).map(flat).join('\n')
}

const request = async (path: string, init: RequestInit, fallback: string) => {
  const res = await fetch(`/api/${path}`, { credentials: 'include', ...init })
  const body = (await res.json().catch(() => ({}))) as {
    doc?: Record<string, unknown>
    errors?: { message?: string }[]
  }
  if (!res.ok) throw new Error(body.errors?.[0]?.message || fallback)
  return body
}
const json = (method: 'PATCH' | 'POST', data: Record<string, unknown>): RequestInit => ({
  body: JSON.stringify(data),
  headers: { 'Content-Type': 'application/json' },
  method,
})

const relIds = (value: unknown) =>
  ((value ?? []) as unknown[])
    .map((v) => (typeof v === 'object' && v ? (v as { id: number }).id : (v as number)))
    .filter((v): v is number => typeof v === 'number')

const Section: React.FC<{
  action?: React.ReactNode
  children: React.ReactNode
  icon: React.ElementType
  label: string
}> = ({ action, children, icon: Icon, label }) => (
  <section className="flex flex-col gap-2.5">
    <h3 className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
      <Icon aria-hidden className="size-4" />
      <span className="flex-1">{label}</span>
      {action}
    </h3>
    {children}
  </section>
)

/** Where a card is moved: another project of the same workspace (its status is kept). */
type MoveTarget = { label: string; projectId: number }

/**
 * Picks the project to move a card to. Moving saves the card form first, then moves it
 * (`moveTask`).
 */
const MoveDialog: React.FC<{
  currentProjectId: number
  onMove: (target: MoveTarget) => Promise<void> // eslint-disable-line no-unused-vars
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  pending: boolean
}> = ({ currentProjectId, onMove, onOpenChange, open, pending }) => {
  const { dir, t } = useI18n()
  const [destinations, setDestinations] = useState<CardDestination[] | null>(null)
  const [projectId, setProjectId] = useState(currentProjectId)

  useEffect(() => {
    if (!open) return
    setProjectId(currentProjectId)
    if (destinations) return
    cardDestinations()
      .then(setDestinations)
      .catch(() => setDestinations([]))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const project = destinations?.find((p) => p.id === projectId)
  const unchanged = projectId === currentProjectId

  const confirm = () => {
    if (!project || unchanged || pending) return
    void onMove({ label: project.name, projectId: project.id })
  }

  return (
    <Dialog onOpenChange={(next) => !pending && onOpenChange(next)} open={open}>
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <span className="grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
          <ArrowLeftRight aria-hidden className="size-5" />
        </span>
        <DialogTitle className="text-start">{t('card.move.title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('card.move.title')}</DialogDescription>
        {destinations === null ? (
          <div className="flex justify-center py-6 text-muted-foreground">
            <Loader2 aria-hidden className="size-5 animate-spin" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-foreground/80">
                <ProjectIcon aria-hidden className="size-4 text-muted-foreground" />
                {t('card.move.project')}
              </span>
              <Select
                dir={dir}
                onValueChange={(v) => setProjectId(Number(v))}
                value={String(projectId)}
              >
                <SelectTrigger
                  aria-label={t('card.move.project')}
                  className="mb-0 h-11 w-full rounded-xl"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {destinations.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      <ProjectAvatar
                        className="size-5 rounded-md text-[0.55rem]"
                        name={p.name}
                        src={p.avatarUrl}
                      />
                      <span dir="auto">{p.name}</span>
                      {p.id === currentProjectId && (
                        <span className="text-xs text-muted-foreground">
                          ({t('card.move.current')})
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!unchanged && (
              <p className="rounded-xl bg-warning/10 px-3 py-2 text-xs leading-6 text-warning-foreground">
                {t('card.move.otherProject')}
              </p>
            )}
          </div>
        )}
        <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            className="h-11 rounded-xl"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            type="button"
            variant="ghost"
          >
            {t('common.cancel')}
          </Button>
          <Button
            className="h-11 rounded-xl px-5"
            disabled={!project || unchanged || pending}
            onClick={confirm}
            type="button"
          >
            {pending ? (
              <Loader2 aria-hidden className="size-4 animate-spin" />
            ) : (
              <ArrowLeftRight aria-hidden className="size-4" />
            )}
            {t(pending ? 'card.moving' : 'card.move')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const chip =
  'flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:cursor-default disabled:hover:text-muted-foreground max-sm:h-7 max-sm:gap-1 max-sm:px-2.5 max-sm:text-[0.7rem] max-sm:[&_svg]:size-3.5'

/** One card property under a small caption, so the header's chips read as labelled fields. */
const Field: React.FC<{ children: React.ReactNode; className?: string; label: string }> = ({
  children,
  className,
  label,
}) => (
  <div className={cn('flex min-w-0 flex-col gap-1', className)}>
    <span className="px-1 text-[0.7rem] font-semibold text-muted-foreground">{label}</span>
    <div className="flex items-center">{children}</div>
  </div>
)

const PHONE = '(width < 40rem)'
const onPhoneChange = (cb: () => void) => {
  const mq = window.matchMedia(PHONE)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

/**
 * Phone, new card: a block that folds away under the "More options" toggle. It animates its row
 * height (0fr to 1fr), so the content keeps its layout while it opens instead of re-wrapping each
 * frame; `gap` cancels the parent's gap while folded. Folded blocks are inert (no tab stops).
 */
const Fold: React.FC<{
  children: React.ReactNode
  className?: string
  folded: boolean
  gap: string
  on: boolean
}> = ({ children, className, folded, gap, on }) =>
  on ? (
    <div
      aria-hidden={folded || undefined}
      className={cn(
        'grid transition-[grid-template-rows,margin,opacity] duration-300 ease-out motion-reduce:transition-none',
        folded ? `grid-rows-[0fr] opacity-0 ${gap}` : 'grid-rows-[1fr]',
        className,
      )}
      inert={folded}
    >
      {/* The 4px inset keeps focus rings inside the clipped box. */}
      <div className="-m-1 min-h-0 overflow-hidden p-1">{children}</div>
    </div>
  ) : (
    children
  )

/**
 * A card's form, to create one (no `taskId`) or to open and edit one. Properties sit in a row of
 * chips under the title (status, assignees, approvers, priority, due date, files); description,
 * checklist and attachments follow. Files are attached with the paperclip, by dropping them on
 * the form, or by pasting them (Ctrl+V).
 *
 * Every project member edits cards. Approvers change only by a project admin or the card's
 * creator; each approver ticks their own approval once the card is done; removing or renaming an
 * existing file is for the creator, the assignees and admins (all enforced by the server too).
 */
export const CardDialog: React.FC<{
  canEdit: boolean
  isAdmin: boolean
  labels: BoardLabel[]
  meId: number
  members: BoardMember[]
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  projectId: number
  /** Column the card starts in (new cards) or its status as the board knows it. */
  status: TaskStatus
  taskId?: number
  /** Due date a new card starts with (e.g. the day picked on the calendar). */
  initialDue?: string
  /**
   * A new card made outside a board: the projects it may go in, as a chip that can be changed.
   * The parent swaps in the chosen project's people and labels.
   */
  projectChoice?: {
    onChange: (id: number) => void // eslint-disable-line no-unused-vars
    projects: { avatarUrl?: null | string; id: number; name: string }[]
  }
}> = ({
  canEdit,
  isAdmin,
  labels: projectLabels,
  meId,
  members,
  onOpenChange,
  projectId,
  status: initialStatus,
  taskId,
  initialDue,
  projectChoice,
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const editing = taskId !== undefined
  // Phone, new card: the secondary chips stay folded behind a "More" toggle, so the form is short
  // while the keyboard is open. Folding animates both ways; folded parts are inert (no tab stops).
  const [more, setMore] = useState(false)
  const phone = useSyncExternalStore(
    onPhoneChange,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )
  const fold = !editing && phone
  const folded = fold && !more
  const amMember = members.some((m) => m.id === meId)

  const [loading, setLoading] = useState(editing)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [checklist, setChecklist] = useState<{ id?: string; title: string } | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [draft, setDraft] = useState('')
  /** The checklist item being edited in place, and its text so far. */
  const [editItem, setEditItem] = useState<{ key: number; text: string } | null>(null)
  const [assignees, setAssignees] = useState<number[]>(editing || !amMember ? [] : [meId])
  const [labels, setLabels] = useState<number[]>([])
  const [status, setStatus] = useState<TaskStatus>(initialStatus)
  const [approvers, setApprovers] = useState<number[]>([])
  const [approvals, setApprovals] = useState<number[]>([])
  const [approving, setApproving] = useState(false)
  const [archived, setArchived] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [pinning, setPinning] = useState(false)
  // As saved: who may manage the card's existing files, and which files those are.
  const [savedAssignees, setSavedAssignees] = useState<number[]>([])
  const [savedFiles, setSavedFiles] = useState<number[]>([])
  // The project's labels as this dialog last saw them: props, plus what was created, edited or
  // deleted here (the launcher's props do not refresh).
  const [allLabels, setAllLabels] = useState<BoardLabel[]>(projectLabels)
  useEffect(() => setAllLabels(projectLabels), [projectLabels])
  const [due, setDue] = useState<null | string>(initialDue ?? null)
  // Empty on a new card: the server sets it to the moment the card is made.
  const [start, setStart] = useState<null | string>(null)
  // Cards this one waits for; the project's cards load when the picker first opens.
  const [deps, setDeps] = useState<number[]>([])
  const [projectCardList, setProjectCardList] = useState<null | ProjectCard[]>(null)
  const [priority, setPriority] = useState<Priority>('medium')
  // Another project chosen for a new card: people, labels and dependencies belong to a project.
  const shownProject = useRef(projectId)
  useEffect(() => {
    if (shownProject.current === projectId) return
    shownProject.current = projectId
    const ids = new Set(members.map((m) => m.id))
    setAssignees((list) => {
      const kept = list.filter((id) => ids.has(id))
      return kept.length || !ids.has(meId) ? kept : [meId]
    })
    setApprovers((list) => list.filter((id) => ids.has(id)))
    setLabels([])
    setDeps([])
    setProjectCardList(null)
  }, [projectId]) // eslint-disable-line react-hooks/exhaustive-deps
  const [difficulty, setDifficulty] = useState<Difficulty>('')
  // Repeat: the rule as chosen here, the occurrence's series (if any) and, when a change could be
  // for this occurrence only or for the series, the question.
  const [rule, setRule] = useState<null | Recurrence>(null)
  const [series, setSeries] = useState<null | SeriesInfo>(null)
  const [askScope, setAskScope] = useState(false)
  const [files, setFiles] = useState<Attachment[]>([])
  const [uploading, setUploading] = useState<Uploading[]>([])
  const [renaming, setRenaming] = useState<null | number>(null)
  const [cover, setCover] = useState<null | number>(null)
  const [creatorId, setCreatorId] = useState<null | number>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [dropping, setDropping] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const nextKey = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const readOnly = !canEdit
  const [moving, setMoving] = useState(false)
  const [history, setHistory] = useState(false)
  // The comment being typed (kept with the card's draft) and the close-without-saving prompt.
  const [commentDraft, setCommentDraft] = useState<CommentDraft>(EMPTY_COMMENT)
  const [confirmClose, setConfirmClose] = useState(false)
  // Mobile only: the optional properties are folded away until asked for (or already set).
  const confirmTitleId = useId()

  /** Files dropped or pasted on the comment box belong to the comment, not the card. */
  const inComposer = (target: EventTarget | null) =>
    !!(target as HTMLElement | null)?.closest?.(`[${COMPOSER_ATTR}]`)

  // Opening a card: load everything the board does not carry.
  useEffect(() => {
    if (!editing) return
    let live = true
    request(`tasks/${taskId}?depth=1`, {}, t('common.error'))
      // GET by id answers with the document itself; create/update wrap it in `doc`.
      .then((body) => {
        const doc = (body.doc ?? body) as Record<string, unknown>
        if (!live || !doc.id) return
        const lists = (doc.checklists ?? []) as {
          id?: string
          items?: { done?: boolean; id?: string; text: string }[]
          title: string
        }[]
        setTitle(String(doc.title ?? ''))
        setDescription(fromRichText(doc.description))
        setChecklist(lists[0] ? { id: lists[0].id, title: lists[0].title } : null)
        setItems(
          lists.flatMap((c) =>
            (c.items ?? []).map((i) => ({
              done: Boolean(i.done),
              id: i.id,
              key: nextKey.current++,
              text: i.text,
            })),
          ),
        )
        setAssignees(relIds(doc.assignees))
        setSavedAssignees(relIds(doc.assignees))
        setApprovers(relIds(doc.approvers))
        setApprovals(relIds(doc.approvals))
        setStatus(asStatus(doc.status))
        setArchived(Boolean(doc.archived))
        setPinned(Boolean(doc.pinned))
        setLabels(relIds(doc.labels))
        setDue((doc.dueDate as null | string) ?? null)
        setStart((doc.startDate as null | string) ?? null)
        setDeps(relIds(doc.dependsOn))
        setPriority(asPriority(doc.priority))
        setDifficulty(asDifficulty(doc.difficulty))
        const seriesId =
          typeof doc.series === 'object'
            ? (doc.series as { id?: number } | null)?.id
            : (doc.series as number | undefined)
        if (seriesId)
          void seriesInfo(seriesId).then((info) => {
            if (!live || !info) return
            setSeries(info)
            setRule(info.active ? info.rule : null)
          })
        const creator = doc.createdBy as { id?: number } | null | number | undefined
        setCreatorId(typeof creator === 'object' ? (creator?.id ?? null) : (creator ?? null))
        const names = (doc.attachmentNames ?? {}) as Record<string, string>
        setSavedFiles(relIds(doc.attachments))
        setCover(relIds(doc.cover ? [doc.cover] : [])[0] ?? null)
        setFiles(
          (
            (doc.attachments ?? []) as (
              | {
                  createdAt?: string
                  filename?: string
                  id: number
                  mimeType?: string
                  url?: string
                }
              | number
            )[]
          )
            .filter(
              (
                f,
              ): f is {
                createdAt?: string
                filename?: string
                id: number
                mimeType?: string
                url?: string
              } => typeof f === 'object' && !!f,
            )
            .map((f) => ({
              createdAt: f.createdAt ?? null,
              file: f.filename ?? '',
              id: f.id,
              mimeType: f.mimeType ?? null,
              name: names[String(f.id)] || baseName(f.filename ?? ''),
              url: f.url ?? null,
            })),
        )
      })
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [editing, taskId]) // eslint-disable-line react-hooks/exhaustive-deps

  const coverFile = files.find((f) => f.id === cover)
  const chosenMembers = members.filter((m) => assignees.includes(m.id))
  const chosenApprovers = members.filter((m) => approvers.includes(m.id))
  const isCreator = !editing || (creatorId !== null && creatorId === meId)
  const canManageApprovers = canEdit && (isAdmin || isCreator)
  // Existing files: creator, assignees (as saved) and admins. Files added in this form: anyone.
  const canManageSavedFiles = canEdit && (isAdmin || isCreator || savedAssignees.includes(meId))
  const canManageFile = (id: number) => canManageSavedFiles || !savedFiles.includes(id)
  // Approvers as the server will see them: with none chosen, the assignees.
  const effectiveApprovers = approvers.length ? approvers : assignees
  const amApprover = editing && effectiveApprovers.includes(meId) && approvers.includes(meId)
  const approved = approvers.length > 0 && approvers.every((id) => approvals.includes(id))
  const chosenLabels = allLabels.filter((l) => labels.includes(l.id))
  /**
   * Cards this one may wait for: not itself, and none that already waits for it (directly or
   * through others), which would make a loop. The server checks the same.
   */
  const depChoices = (() => {
    if (!projectCardList) return []
    if (!editing) return projectCardList
    const byId = new Map(projectCardList.map((c) => [c.id, c]))
    const waitsForMe = (id: number, seen = new Set<number>()): boolean => {
      if (id === taskId) return true
      if (seen.has(id)) return false
      seen.add(id)
      return (byId.get(id)?.dependsOn ?? []).some((d) => waitsForMe(d, seen))
    }
    return projectCardList.filter((c) => c.id !== taskId && !waitsForMe(c.id))
  })()
  const toggle = (ids: number[], id: number) =>
    ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  const doneItems = items.filter((i) => i.done).length

  const addItem = () => {
    const text = draft.trim()
    if (!text) return
    setItems((all) => [...all, { done: false, key: nextKey.current++, text }])
    setDraft('')
  }

  const commitEdit = () => {
    if (!editItem) return
    const text = editItem.text.trim()
    if (text) setItems((all) => all.map((x) => (x.key === editItem.key ? { ...x, text } : x)))
    setEditItem(null)
  }

  const takenLabel = (name: string) =>
    allLabels.some((l) => l.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())
  /** Runs a label request; a toast on failure. Resolves to whether it worked. */
  const labelRequest = async (work: () => Promise<void>) => {
    try {
      await work()
      router.refresh()
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : ''
      // Someone else may have taken the name since this dialog loaded the labels.
      toast.error(
        /already exists/i.test(message) ? t('label.duplicate') : message || t('common.error'),
      )
      return false
    }
  }

  const createLabel = async (name: string, color: string) => {
    if (takenLabel(name)) {
      toast.error(t('label.duplicate'))
      return false
    }
    return labelRequest(async () => {
      const { doc } = await request(
        'labels',
        json('POST', { color, name, project: projectId }),
        t('common.error'),
      )
      const id = doc?.id as number | undefined
      if (!id) throw new Error(t('common.error'))
      setAllLabels((all) => [...all, { color, createdBy: meId, id, name }])
      setLabels((all) => [...all, id])
    })
  }

  const filesRef = useRef(files)
  filesRef.current = files

  /** Uploads to the media library at once; the card links them when it is saved. */
  const upload = async (picked: File[]) => {
    if (readOnly) return
    for (const file of picked) {
      const key = nextKey.current++
      // Pasted screenshots arrive as "image.png": store them under a dated name and ask for a
      // real one (the rename field opens once the upload is done).
      const pasted = !file.name || file.name === 'image.png'
      const name = pasted
        ? `paste-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`
        : file.name
      setUploading((all) => [...all, { key, name }])
      try {
        const form = new FormData()
        form.append('file', file, name)
        form.append('_payload', JSON.stringify({ alt: name }))
        const { doc } = await request(
          'media',
          { body: form, method: 'POST' },
          t('card.attach.failed', { name }),
        )
        if (doc) {
          const stored = (doc.filename as string) ?? name
          setFiles((all) => [
            ...all,
            {
              file: stored,
              id: doc.id as number,
              mimeType: (doc.mimeType as string) ?? null,
              name: pasted ? t('card.attach.pasted') : baseName(file.name),
              url: (doc.url as string) ?? null,
            },
          ])
          // The first image of a card becomes its cover (it can be taken off again).
          if (
            ((doc.mimeType as string) ?? '').startsWith('image/') &&
            !filesRef.current.some((f) => f.mimeType?.startsWith('image/'))
          )
            setCover((c) => c ?? (doc.id as number))
          if (pasted) setRenaming(doc.id as number)
        }
      } catch {
        toast.error(t('card.attach.failed', { name }))
      } finally {
        setUploading((all) => all.filter((u) => u.key !== key))
      }
    }
  }

  // The card's creator or a project admin may delete it (the server enforces the same rule).
  const canDelete =
    editing && !loading && canEdit && (isAdmin || (creatorId !== null && creatorId === meId))
  const canMoveOut = canDelete

  /** The current user ticks (or unticks) their own approval; saved at once. */
  const toggleApproval = async () => {
    if (!amApprover || approving) return
    const next = approvals.includes(meId)
      ? approvals.filter((id) => id !== meId)
      : [...approvals, meId]
    setApproving(true)
    try {
      const { doc } = await request(
        `tasks/${taskId}`,
        json('PATCH', { approvals: next }),
        t('common.error'),
      )
      setApprovals(relIds(doc?.approvals ?? next))
      toast.success(t(next.includes(meId) ? 'card.approve.done' : 'card.approve.undone'))
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setApproving(false)
    }
  }

  /** Pins the card to the top of its column (the server places it), or unpins it; saved at once. */
  const togglePinned = async () => {
    if (!editing || pinning || !canEdit) return
    setPinning(true)
    try {
      await request(`tasks/${taskId}`, json('PATCH', { pinned: !pinned }), t('common.error'))
      setPinned(!pinned)
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setPinning(false)
    }
  }

  /** Archive or restore the card; saved at once. */
  const toggleArchived = async () => {
    if (!editing || archiving || !canEdit) return
    setArchiving(true)
    try {
      await request(`tasks/${taskId}`, json('PATCH', { archived: !archived }), t('common.error'))
      toast.success(t(archived ? 'card.unarchived' : 'card.archivedDone'))
      setArchived(!archived)
      onOpenChange(false)
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setArchiving(false)
    }
  }

  const remove = async () => {
    if (!canDelete || deleting) return
    setDeleting(true)
    setError(null)
    try {
      // To the trash: its creator or a project admin can bring it back for a while.
      const result = await trashTask(taskId!)
      if (result.error) throw new Error(result.error)
      toast.success(t('card.delete.done'))
      removeDraft(draftId)
      close()
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('card.delete.failed'))
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  /** Saves the form; with a `target`, then moves the card there (list, maybe another project). */
  /** The card as it would be saved (the pending checklist draft included). */
  const buildData = () => {
    const pendingItem = draft.trim()
    const allItems: Item[] = [
      ...items,
      ...(pendingItem ? [{ done: false, key: -1, text: pendingItem }] : []),
    ]
    return {
      // Only those who may change approvers send them (the server refuses others).
      ...(canManageApprovers ? { approvers } : {}),
      assignees,
      attachmentNames: Object.fromEntries(files.map((f) => [String(f.id), f.name])),
      attachments: files.map((f) => f.id),
      cover: cover !== null && files.some((f) => f.id === cover) ? cover : null,
      checklists: allItems.length
        ? [
            {
              items: allItems.map((i) => ({
                done: i.done,
                text: i.text,
                ...(i.id ? { id: i.id } : {}),
              })),
              title: checklist?.title ?? t('card.new.checklist'),
              ...(checklist?.id ? { id: checklist.id } : {}),
            },
          ]
        : [],
      description: description.trim() ? toRichText(description.trim()) : null,
      dependsOn: deps,
      difficulty: difficulty || null,
      dueDate: due,
      labels,
      startDate: start,
      priority,
      status,
      title: title.trim(),
    }
  }

  // What the card looked like when opened: Save stays off until something differs, and the
  // "saved" toast can put it back (Undo).
  const baseline = useRef<null | ReturnType<typeof buildData>>(null)
  const [baselineJson, setBaselineJson] = useState<null | string>(null)
  // New cards too: their defaults are the baseline, so an untouched form closes without asking.
  useEffect(() => {
    if (loading) return
    baseline.current = buildData()
    setBaselineJson(JSON.stringify(baseline.current))
  }, [loading]) // eslint-disable-line react-hooks/exhaustive-deps
  const savedRule = series?.active ? series.rule : null
  const ruleChanged = !sameRule(rule, savedRule)
  const dirty =
    !editing || baselineJson === null || ruleChanged || JSON.stringify(buildData()) !== baselineJson
  /** Fields a repeating task's later occurrences copy (dates included). */
  const templateOf = (d: ReturnType<typeof buildData>) =>
    JSON.stringify([
      d.title,
      d.description,
      d.assignees,
      d.approvers,
      d.labels,
      d.priority,
      d.dueDate,
      d.startDate,
      d.checklists.map((c) => c.items.map((i) => i.text)),
    ])

  // Drafts: unsaved edits (and an unsent comment) survive closing the card by accident.
  const draftId = draftKey(meId, editing ? { taskId } : { projectId })
  const changed = !readOnly && baselineJson !== null && JSON.stringify(buildData()) !== baselineJson
  const hasUnsaved = changed || !commentDraftEmpty(commentDraft)
  // A draft kept earlier, offered once the card is loaded.
  const [offer, setOffer] = useState<CardDraft | null>(null)
  useEffect(() => setOffer(readDraft(draftId)), [draftId])
  // Set once the user decided how the card closes (saved, deleted, draft kept or discarded).
  const settled = useRef(false)

  const snapshot = (): Omit<CardDraft, 'savedAt'> => ({
    ...(changed
      ? {
          form: {
            approvers,
            assignees,
            checklist,
            description,
            deps,
            due,
            files,
            start,
            itemDraft: draft,
            items: items.map(({ done, id, text }) => ({ done, id, text })),
            labels,
            priority,
            difficulty,
            status,
            title,
          },
        }
      : {}),
    ...(commentDraftEmpty(commentDraft) ? {} : { comment: commentDraft }),
  })

  const applyDraft = (saved: CardDraft) => {
    const f = saved.form
    if (f && !readOnly) {
      const isMember = (id: number) => members.some((m) => m.id === id)
      setTitle(f.title)
      setDescription(f.description)
      setChecklist(f.checklist)
      setItems(f.items.map((i) => ({ ...i, key: nextKey.current++ })))
      setDraft(f.itemDraft)
      setAssignees(f.assignees.filter(isMember))
      if (canManageApprovers) setApprovers(f.approvers.filter(isMember))
      setLabels(f.labels.filter((id) => allLabels.some((l) => l.id === id)))
      setStatus(asStatus(f.status))
      setDue(f.due)
      if (f.start !== undefined) setStart(f.start)
      if (f.deps !== undefined) setDeps(f.deps)
      setPriority(asPriority(f.priority))
      setDifficulty(asDifficulty(f.difficulty))
      setFiles(f.files)
    }
    if (saved.comment && editing) setCommentDraft(saved.comment)
  }

  const close = () => {
    settled.current = true
    onOpenChange(false)
  }
  /** Cancel, Escape: asks what to do with unsaved changes first. */
  const requestClose = () => {
    if (pending) return
    if (hasUnsaved) setConfirmClose(true)
    else close()
  }
  const keepDraft = () => {
    if (writeDraft(draftId, snapshot())) toast.success(t('draft.saved'))
    else toast.error(t('common.error'))
    close()
  }
  const discardDraft = () => {
    removeDraft(draftId)
    close()
  }

  // Closed some other way (tab closed, page left, card archived): keep the changes as a draft.
  const autosave = useRef<() => void>(() => undefined)
  autosave.current = () => {
    if (!settled.current && hasUnsaved) writeDraft(draftId, snapshot())
  }
  useEffect(() => {
    const onHide = () => autosave.current()
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      autosave.current()
    }
  }, [])

  const undo = async (data: ReturnType<typeof buildData>) => {
    try {
      await request(`tasks/${taskId}`, json('PATCH', data), t('card.undo.failed'))
      toast.success(t('card.undo.done'))
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('card.undo.failed'))
    }
  }

  const save = async (target?: MoveTarget, scope?: 'all' | 'this') => {
    if (!title.trim() || pending || readOnly || uploading.length || (!target && !dirty)) return
    if (status === 'done' && !assignees.length && !approvers.length) {
      setError(t('card.doneNeedsAssignee'))
      return
    }
    if (rule && !due) {
      setError(t('repeat.series.needsDue'))
      return
    }
    const data = buildData()
    // An occurrence's own fields changed: for this one only, or this and the following?
    const templateChanged =
      !!series?.active && !!baseline.current && templateOf(data) !== templateOf(baseline.current)
    if (!scope && !target && templateChanged && series?.canManage && !ruleChanged) {
      setAskScope(true)
      return
    }
    setAskScope(false)
    setPending(true)
    setError(null)
    const check = (result: { error?: string }) => {
      if (result.error) throw new Error(result.error)
    }
    try {
      if (editing) {
        await request(`tasks/${taskId}`, json('PATCH', data), t('common.error'))
        if (target) {
          const result = await moveTask(taskId, target.projectId)
          if (result.error) throw new Error(result.error)
        }
        // The series follows: a new or changed rule, a stop, or "this and following".
        if (series?.active && !rule) check(await stopSeries(series.id))
        else if (rule && (ruleChanged || !series?.active))
          check(await makeTaskRecurring(taskId, rule))
        else if (series?.active && scope === 'all')
          check(await updateTaskSeries(series.id, { fromTaskId: taskId }))
      } else {
        const created = await request(
          'tasks',
          json('POST', { ...data, project: projectId }),
          t('common.error'),
        )
        if (rule && created.doc?.id) check(await makeTaskRecurring(Number(created.doc.id), rule))
      }
      const before = baseline.current
      if (target) toast.success(t('card.move.done', { project: target.label }))
      else if (editing && before)
        toast.success(t('card.edit.saved'), {
          action: { label: t('card.undo'), onClick: () => void undo(before) },
          duration: 8000,
        })
      else toast.success(t(editing ? 'card.edit.saved' : 'card.new.created'))
      setMoving(false)
      // The card's fields are saved; an unsent comment stays waiting for the next visit.
      if (commentDraftEmpty(commentDraft)) removeDraft(draftId)
      else writeDraft(draftId, { comment: commentDraft })
      close()
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
      setMoving(false)
    } finally {
      setPending(false)
    }
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    void save()
  }

  // The status badges and the card tools: in the header on desktop, in the sticky top bar on mobile.
  const pills = (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      {/* On phones the status is already a field below, so the top bar leaves it out. */}
      <span
        className="flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-medium text-white max-sm:hidden"
        style={{ background: STATUS_COLOR[status] }}
      >
        <CircleDot aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{t(STATUS_LABEL[status])}</span>
      </span>
      {editing && status === 'done' && approvers.length > 0 && (
        <span
          className={cn(
            'flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.7rem] font-medium',
            approved
              ? 'bg-success/15 text-success-foreground'
              : 'bg-warning/15 text-warning-foreground',
          )}
        >
          <BadgeCheck aria-hidden className="size-3.5" />
          {approved ? t('card.approved') : t('card.awaitingApproval')}
        </span>
      )}
      {archived && (
        <span className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[0.7rem] font-medium text-muted-foreground">
          <Archive aria-hidden className="size-3.5" />
          {t('card.archived')}
        </span>
      )}
    </span>
  )

  /** Copy link and history: the first entries of the card's ⋯ menu. */
  const linkItems = (
    <>
      <DropdownMenuItem
        onSelect={() =>
          navigator.clipboard
            .writeText(`${window.location.origin}/task/${taskId}`)
            .then(() => toast.success(t('card.linkCopied')))
            .catch(() => toast.error(t('common.error')))
        }
      >
        <Link2 aria-hidden />
        {t('card.copyLink')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setHistory(true)}>
        <History aria-hidden />
        {t('history.open')}
      </DropdownMenuItem>
    </>
  )
  const tools = editing && (
    <DropdownMenu dir={dir}>
      <DropdownMenuTrigger
        aria-label={t('card.moreActions')}
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background/70 hover:text-primary"
      >
        <Ellipsis aria-hidden className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {linkItems}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    // Radix's own close requests (outside clicks, focus leaving for a picker) are ignored: Save,
    // Cancel, Escape and a click on the backdrop close the form. Escape inside an
    // open picker closes only that picker.
    <Dialog onBack={requestClose} onOpenChange={() => undefined} open>
      <DialogContent
        className={cn(
          'max-h-[92dvh] gap-0 overflow-hidden rounded-3xl border-none shadow-2xl sm:max-w-4xl lg:max-w-6xl',
          DIALOG_FLUSH,
        )}
        dir={dir}
        // Escape and the backdrop work like Cancel: unsaved changes are asked about first.
        onEscapeKeyDown={(e) => {
          // Escape in the comment box first closes its mention list or reply.
          if ((e.target as HTMLElement | null)?.closest?.(`[${COMPOSER_ATTR}][data-busy]`)) {
            e.preventDefault()
            return
          }
          if (confirmClose) setConfirmClose(false)
          else if (confirmDelete) setConfirmDelete(false)
          else requestClose()
        }}
        onInteractOutside={(e) => e.preventDefault()}
        // Only the backdrop counts, not a toast or something floating above the form.
        onPointerDownOutside={(e) => {
          if (!(e.target as HTMLElement | null)?.closest?.('[data-slot="dialog-overlay"]')) return
          // An open picker closes first; the form stays.
          if (document.querySelector('[data-radix-popper-content-wrapper] [role=dialog]')) return
          if (confirmClose) setConfirmClose(false)
          else requestClose()
        }}
        showCloseButton={false}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false)
        }}
        onDragOver={(e) => {
          if (inComposer(e.target)) {
            setDropping(false)
            return
          }
          if (readOnly || !e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDropping(true)
        }}
        onDrop={(e) => {
          if (inComposer(e.target)) return
          if (readOnly || !e.dataTransfer.files.length) return
          e.preventDefault()
          setDropping(false)
          void upload([...e.dataTransfer.files])
        }}
        onPaste={(e) => {
          // Text pastes into the fields as usual; only files become attachments.
          const pasted = [...e.clipboardData.files]
          if (!pasted.length || readOnly || inComposer(e.target)) return
          // Copying from Word/Excel brings text and a picture of it: into a text box, keep the text.
          const target = e.target as HTMLElement
          if (
            e.clipboardData.types.includes('text/plain') &&
            /^(INPUT|TEXTAREA)$/.test(target.tagName)
          )
            return
          e.preventDefault()
          void upload(pasted)
        }}
      >
        {dropping && (
          <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-primary bg-background/85 backdrop-blur-sm">
            <span className="flex flex-col items-center gap-2 text-sm font-semibold text-primary">
              <UploadCloud aria-hidden className="size-8" />
              {t('card.attach.hint')}
            </span>
          </div>
        )}

        {confirmClose && (
          <div
            className="absolute inset-0 z-30 grid place-items-center bg-background/70 p-4 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && setConfirmClose(false)}
          >
            <div
              aria-labelledby={confirmTitleId}
              aria-modal
              className="flex w-full max-w-md flex-col gap-3 rounded-3xl border bg-popover p-5 shadow-2xl"
              role="alertdialog"
            >
              <h2 className="flex items-center gap-2 text-base font-semibold" id={confirmTitleId}>
                <PencilLine aria-hidden className="size-5 text-primary" />
                {t('draft.title')}
              </h2>
              <p className="text-sm leading-6 text-muted-foreground">{t('draft.body')}</p>
              <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  className="h-10 rounded-xl"
                  onClick={() => setConfirmClose(false)}
                  type="button"
                  variant="ghost"
                >
                  <Pencil aria-hidden />
                  {t('draft.back')}
                </Button>
                <Button
                  className="h-10 rounded-xl text-destructive hover:bg-muted"
                  onClick={discardDraft}
                  type="button"
                  variant="ghost"
                >
                  <Trash2 aria-hidden />
                  {t('draft.discard')}
                </Button>
                <Button
                  autoFocus
                  className="h-10 rounded-xl px-5"
                  onClick={keepDraft}
                  type="button"
                >
                  <Save aria-hidden />
                  {t('draft.keep')}
                </Button>
              </div>
            </div>
          </div>
        )}

        <form
          className="flex max-h-[92dvh] flex-col max-sm:max-h-[calc(var(--sheet-h,92dvh)-1.25rem)] max-sm:overflow-y-auto max-sm:overscroll-contain"
          noValidate
          onSubmit={submit}
        >
          {/* Mobile: a bottom sheet. A new card has just the small close mark of the other "new …"
          sheets; an existing one has a borderless row: the card tools, then the same mark, at the end. */}
          {!editing && (
            <button
              aria-label={t('common.cancel')}
              className="absolute end-4 top-4 z-20 cursor-pointer rounded-xs text-muted-foreground opacity-70 sm:hidden"
              onClick={requestClose}
              type="button"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
          {editing && (
            <div className="sticky top-0 z-10 -mt-2 flex shrink-0 items-center gap-0.5 bg-background px-2 sm:hidden">
              <span className="min-w-0 flex-1 px-1">{pills}</span>
              {editing && !readOnly && (
                <DropdownMenu dir={dir}>
                  <DropdownMenuTrigger
                    aria-label={t('card.moreActions')}
                    className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground active:bg-muted"
                    disabled={loading}
                  >
                    <Ellipsis aria-hidden className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    {linkItems}
                    {!archived && (
                      <DropdownMenuItem
                        disabled={pending || pinning}
                        onSelect={() => void togglePinned()}
                      >
                        {pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                        {t(pinned ? 'card.unpin' : 'card.pin')}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      disabled={pending || archiving}
                      onSelect={() => void toggleArchived()}
                    >
                      {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                      {t(archived ? 'card.unarchive' : 'card.archive')}
                    </DropdownMenuItem>
                    {canMoveOut && (
                      <DropdownMenuItem disabled={pending} onSelect={() => setMoving(true)}>
                        <ArrowLeftRight aria-hidden />
                        {t('card.move')}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      disabled={!canDelete || pending}
                      onSelect={() => setConfirmDelete(true)}
                    >
                      <Trash2 aria-hidden />
                      {t('card.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <button
                aria-label={t('common.cancel')}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground opacity-70 active:bg-muted"
                onClick={requestClose}
                type="button"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
          )}
          {/* Fields on one side, the conversation on the other (stacked on narrow screens). */}
          <div className="flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto lg:flex-row max-sm:flex-auto max-sm:shrink-0 max-sm:overflow-visible">
            <div className="flex min-w-0 flex-1 flex-col [scrollbar-width:thin] lg:min-h-0 lg:overflow-y-auto">
              {coverFile?.url && (
                <div className="relative shrink-0 border-b bg-black/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    alt=""
                    className="mx-auto max-h-56 w-full object-contain max-sm:max-h-44"
                    src={coverFile.url}
                  />
                  {!readOnly && canManageFile(coverFile.id) && (
                    <button
                      className="absolute end-3 bottom-3 cursor-pointer rounded-lg bg-background/85 px-3 py-1.5 text-xs font-semibold shadow backdrop-blur transition-colors hover:bg-background"
                      onClick={() => setCover(null)}
                      type="button"
                    >
                      {t('card.attach.removeCover')}
                    </button>
                  )}
                </div>
              )}
              <header className="flex flex-col gap-3 px-6 pt-5 pb-4 max-sm:gap-2.5 max-sm:px-4 max-sm:pb-3 max-sm:pt-2">
                <div className="flex items-center justify-between gap-2 max-sm:hidden">
                  {pills}
                  {tools}
                </div>
                {offer && !readOnly && !loading && (
                  <div
                    className="flex flex-wrap items-center gap-2 rounded-2xl border border-warning/30 bg-warning/10 px-3 py-2"
                    role="status"
                  >
                    <PencilLine aria-hidden className="size-4 shrink-0 text-warning-foreground" />
                    <span className="min-w-0 flex-1 text-xs font-medium max-sm:basis-[calc(100%-1.75rem)]">
                      {t(editing ? 'draft.found' : 'draft.foundNew', {
                        time: timeAgo(offer.savedAt, locale),
                      })}
                    </span>
                    <Button
                      className="h-8 rounded-lg max-sm:flex-1"
                      onClick={() => {
                        applyDraft(offer)
                        setOffer(null)
                      }}
                      size="sm"
                      type="button"
                    >
                      <Pencil aria-hidden />
                      {t('draft.restore')}
                    </Button>
                    <Button
                      className="h-8 rounded-lg max-sm:flex-1"
                      onClick={() => {
                        removeDraft(draftId)
                        setOffer(null)
                      }}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden />
                      {t('draft.discard')}
                    </Button>
                  </div>
                )}
                {readOnly && !loading && (
                  <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
                    {t('card.edit.readOnly')}
                  </p>
                )}
                {amApprover && status === 'done' && !loading && (
                  <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-success/10 px-4 py-3">
                    <BadgeCheck aria-hidden className="size-5 text-success-foreground" />
                    <span className="min-w-0 flex-1 text-sm leading-6">
                      {t(
                        approvals.includes(meId) ? 'card.approve.youApproved' : 'card.approve.ask',
                      )}
                    </span>
                    <Button
                      className="h-9 rounded-lg"
                      disabled={approving || pending}
                      onClick={() => void toggleApproval()}
                      size="sm"
                      type="button"
                      variant={approvals.includes(meId) ? 'outline' : 'default'}
                    >
                      {approving && <Loader2 aria-hidden className="size-4 animate-spin" />}
                      {t(approvals.includes(meId) ? 'card.approve.undo' : 'card.approve')}
                    </Button>
                  </div>
                )}
                <DialogTitle className="sr-only">
                  {t(editing ? 'card.edit.title' : 'card.new.title')}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {t('card.new.in', { status: t(STATUS_LABEL[status]) })}
                </DialogDescription>
                <textarea
                  aria-label={t('card.new.name')}
                  autoFocus={!editing}
                  data-shortcut="title"
                  className="field-sizing-content min-h-9 w-full resize-none border-none bg-transparent text-xl leading-8 font-semibold tracking-tight placeholder:text-muted-foreground/45"
                  disabled={loading}
                  maxLength={200}
                  onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
                  onKeyDown={(e) => {
                    // Ctrl/⌘ + Enter is left to the app's "save" shortcut.
                    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) e.preventDefault()
                  }}
                  placeholder={t('card.new.namePlaceholder')}
                  readOnly={readOnly}
                  rows={1}
                  value={title}
                />

                {/* Properties, each under a small caption: people, priority, attachments, then the dates.
                Labels get their own box below. */}
                <div className="flex flex-col items-start gap-3.5 max-sm:gap-3">
                  <div className="flex flex-wrap items-end gap-x-4 gap-y-3 max-sm:order-1">
                    {!editing && projectChoice && (
                      <Field label={t('ptasks.project')}>
                        <DropdownMenu dir={dir}>
                          <DropdownMenuTrigger
                            aria-label={t('ptasks.project')}
                            className={cn(chip, 'max-w-56 text-foreground')}
                            disabled={pending}
                            title={t('ptasks.project')}
                          >
                            {(() => {
                              const p = projectChoice.projects.find((x) => x.id === projectId)
                              return p ? <ProjectLabel {...p} /> : null
                            })()}
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            className="max-h-80 w-60 overflow-y-auto"
                          >
                            <DropdownMenuLabel>{t('ptasks.project')}</DropdownMenuLabel>
                            {projectChoice.projects.map((p) => (
                              <DropdownMenuItem
                                key={p.id}
                                onSelect={() => p.id !== projectId && projectChoice.onChange(p.id)}
                              >
                                <span className="min-w-0 flex-1">
                                  <ProjectLabel {...p} />
                                </span>
                                {p.id === projectId && (
                                  <Check aria-hidden className="text-primary" />
                                )}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </Field>
                    )}
                    <Field label={t('card.status')}>
                      <DropdownMenu dir={dir}>
                        <DropdownMenuTrigger
                          aria-label={`${t('card.status')}: ${t(STATUS_LABEL[status])}`}
                          className={cn(chip, 'text-foreground')}
                          style={{
                            background: `color-mix(in oklch, ${STATUS_COLOR[status]} 18%, transparent)`,
                          }}
                          disabled={readOnly || loading}
                          title={t('card.status')}
                        >
                          <CircleDot
                            aria-hidden
                            className="size-4"
                            style={{ color: STATUS_COLOR[status] }}
                          />
                          {t(STATUS_LABEL[status])}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-48">
                          <DropdownMenuLabel>{t('card.status')}</DropdownMenuLabel>
                          {STATUSES.map((s) => (
                            <DropdownMenuItem key={s} onSelect={() => setStatus(s)}>
                              <CircleDot
                                aria-hidden
                                className="size-4 shrink-0"
                                style={{ color: STATUS_COLOR[s] }}
                              />
                              <span className="flex-1">{t(STATUS_LABEL[s])}</span>
                              {s === status && <Check aria-hidden className="text-primary" />}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </Field>

                    <Field label={t('ptasks.priority')}>
                      <DropdownMenu dir={dir}>
                        <DropdownMenuTrigger
                          aria-label={`${t('ptasks.priority')}: ${t(PRIORITY_LABEL[priority])}`}
                          className={cn(
                            chip,
                            PRIORITY_CHIP[priority],
                            'disabled:hover:text-current',
                          )}
                          disabled={readOnly || loading}
                          title={t('ptasks.priority')}
                        >
                          <Flag aria-hidden className="size-4" />
                          {t(PRIORITY_LABEL[priority])}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-48">
                          <DropdownMenuLabel>{t('ptasks.priority')}</DropdownMenuLabel>
                          {PRIORITIES.map((p) => (
                            <DropdownMenuItem key={p} onSelect={() => setPriority(p)}>
                              <Flag
                                aria-hidden
                                className={cn('size-4 shrink-0', PRIORITY_FLAG[p])}
                              />
                              <span className="flex-1">{t(PRIORITY_LABEL[p])}</span>
                              {p === priority && <Check aria-hidden className="text-primary" />}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </Field>

                    <Fold className="basis-full" folded={folded} gap="-mt-3" on={fold}>
                      <div className={fold ? 'flex items-end gap-x-4' : 'contents'}>
                        <Field label={t('card.difficulty')}>
                          <DropdownMenu dir={dir}>
                            <DropdownMenuTrigger
                              aria-label={`${t('card.difficulty')}: ${difficulty ? t(DIFFICULTY_LABEL[difficulty]) : t('card.difficulty.none')}`}
                              className={cn(chip, difficulty && DIFFICULTY_CHIP[difficulty])}
                              disabled={readOnly || loading}
                              title={t('card.difficulty')}
                            >
                              <Gauge aria-hidden className="size-4" />
                              {difficulty
                                ? t(DIFFICULTY_LABEL[difficulty])
                                : t('card.difficulty.none')}
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-44">
                              <DropdownMenuLabel>{t('card.difficulty')}</DropdownMenuLabel>
                              {DIFFICULTIES.map((d) => (
                                <DropdownMenuItem key={d} onSelect={() => setDifficulty(d)}>
                                  <span className="flex-1">{t(DIFFICULTY_LABEL[d])}</span>
                                  {d === difficulty && (
                                    <Check aria-hidden className="text-primary" />
                                  )}
                                </DropdownMenuItem>
                              ))}
                              {difficulty && (
                                <DropdownMenuItem onSelect={() => setDifficulty('')}>
                                  <span className="flex-1 text-muted-foreground">
                                    {t('card.difficulty.none')}
                                  </span>
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </Field>

                        <Field label={t('card.deps')}>
                          <DropdownMenu
                            dir={dir}
                            onOpenChange={(open) => {
                              if (open && !projectCardList)
                                projectCards(projectId)
                                  .then(setProjectCardList)
                                  .catch(() => setProjectCardList([]))
                            }}
                          >
                            <DropdownMenuTrigger
                              className={cn(
                                chip,
                                deps.length > 0 && 'bg-primary/10 text-primary hover:bg-primary/15',
                              )}
                              disabled={readOnly || loading}
                              title={t('card.deps.title')}
                            >
                              <Link2 aria-hidden className="size-4" />
                              {deps.length
                                ? t('card.deps.count', { n: formatNumber(deps.length, locale) })
                                : t('card.deps.none')}
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="start"
                              className="max-h-80 w-72 overflow-y-auto"
                            >
                              <DropdownMenuLabel>{t('card.deps.title')}</DropdownMenuLabel>
                              {projectCardList === null ? (
                                <div className="grid place-items-center p-4">
                                  <Loader2
                                    aria-hidden
                                    className="size-5 animate-spin text-muted-foreground"
                                  />
                                </div>
                              ) : depChoices.length === 0 ? (
                                <p className="px-2 py-3 text-xs text-muted-foreground">
                                  {t('card.deps.empty')}
                                </p>
                              ) : (
                                depChoices.map((c) => (
                                  <DropdownMenuCheckboxItem
                                    key={c.id}
                                    checked={deps.includes(c.id)}
                                    onCheckedChange={() => setDeps((all) => toggle(all, c.id))}
                                    onSelect={(e) => e.preventDefault()}
                                  >
                                    <span
                                      aria-hidden
                                      className="size-2 shrink-0 rotate-45 rounded-[2px]"
                                      style={{ backgroundColor: STATUS_COLOR[c.status] }}
                                    />
                                    <span className="truncate" dir="auto">
                                      {c.title}
                                    </span>
                                  </DropdownMenuCheckboxItem>
                                ))
                              )}
                              {deps.length > 0 && (
                                <DropdownMenuItem
                                  className="mt-1 border-t rounded-t-none text-muted-foreground"
                                  onSelect={() => setDeps([])}
                                >
                                  <X aria-hidden className="size-4" />
                                  {t('card.clearAll')}
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </Field>
                      </div>
                    </Fold>
                    {!readOnly && (
                      <Field className="max-sm:hidden" label={t('card.attachments')}>
                        <button
                          className={chip}
                          disabled={loading}
                          onClick={() => fileInput.current?.click()}
                          title={t('card.attach.hint')}
                          type="button"
                        >
                          <Paperclip aria-hidden className="size-4" />
                          {t('card.attach')}
                        </button>
                        <input
                          ref={fileInput}
                          className="hidden"
                          multiple
                          onChange={(e) => {
                            void upload([...(e.target.files ?? [])])
                            e.target.value = ''
                          }}
                          type="file"
                        />
                      </Field>
                    )}
                  </div>

                  {/* Start and due take their own row, so the two are never split apart. */}
                  <Fold className="w-full max-sm:order-2" folded={folded} gap="-mt-3" on={fold}>
                    <div className="flex w-full items-end gap-x-5 max-sm:order-2 max-sm:gap-x-3">
                      <Field label={t('ptasks.start')}>
                        <DuePicker
                          disabled={readOnly || loading}
                          kind="start"
                          onChange={setStart}
                          value={start}
                        />
                      </Field>

                      <Field label={t('ptasks.due')}>
                        <DuePicker
                          disabled={readOnly || loading}
                          onChange={setDue}
                          // The rule of a series is changed by its creator or an admin only.
                          repeat={
                            !series?.active || series.canManage
                              ? { onChange: setRule, value: rule }
                              : undefined
                          }
                          value={due}
                        />
                      </Field>
                    </div>
                  </Fold>
                  {series && (
                    <div className={'w-full max-sm:order-3'}>
                      <SeriesStrip
                        currentId={taskId}
                        info={series}
                        onStop={async () => {
                          const result = await stopSeries(series.id)
                          if (result.error) return void toast.error(result.error)
                          toast.success(t('repeat.series.stopped'))
                          setSeries({ ...series, active: false, planned: [] })
                          setRule(null)
                          router.refresh()
                        }}
                      />
                      {series.active && !series.canManage && (
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          {t('repeat.series.onlyManagers')}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {(!readOnly || chosenLabels.length > 0) && (
                  <Fold folded={folded} gap="-mt-2.5" on={fold}>
                    <section aria-label={t('card.new.labels')} className="flex flex-col gap-1">
                      <span className="flex items-center gap-1.5 px-0.5 text-[0.7rem] font-semibold text-muted-foreground">
                        {t('card.new.labels')}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {chosenLabels.map((l) => (
                          <button
                            key={l.id}
                            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium text-white disabled:cursor-default max-sm:h-6 max-sm:gap-1 max-sm:px-2 max-sm:text-[0.7rem]"
                            disabled={readOnly}
                            onClick={() => setLabels((all) => all.filter((x) => x !== l.id))}
                            style={{ background: l.color }}
                            title={l.name}
                            type="button"
                          >
                            <LabelIcon aria-hidden className="size-3.5 shrink-0 max-sm:size-3" />
                            {l.name}
                            {!readOnly && <X aria-hidden className="size-2.5 opacity-80" />}
                          </button>
                        ))}
                        {!readOnly && (
                          <LabelPicker
                            chipClassName={chip}
                            disabled={loading}
                            labels={allLabels}
                            onCreate={isAdmin ? createLabel : undefined}
                            onToggle={(id) => setLabels((all) => toggle(all, id))}
                            selected={labels}
                          />
                        )}
                      </div>
                    </section>
                  </Fold>
                )}
                <Fold folded={folded} gap="-mt-2.5" on={fold}>
                  <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                    <Field label={t('card.new.assignees')}>
                      <DropdownMenu dir={dir}>
                        <DropdownMenuTrigger
                          aria-label={t('card.new.assignees')}
                          className={cn(
                            chip,
                            chosenMembers.length > 0 && 'bg-transparent px-0.5 hover:bg-muted',
                          )}
                          disabled={readOnly || loading}
                          title={chosenMembers.map((m) => m.display).join('، ') || t('card.assign')}
                        >
                          {chosenMembers.length ? (
                            <span className="flex items-center -space-x-1.5">
                              {chosenMembers.slice(0, 5).map((m, i, all) => (
                                <Avatar
                                  key={m.id}
                                  className="size-8"
                                  id={m.id}
                                  name={m.name}
                                  src={m.avatarUrl}
                                  tone={[i, all.length]}
                                />
                              ))}
                              {chosenMembers.length > 5 && (
                                <span className="grid size-8 place-items-center rounded-full bg-muted text-[0.65rem] font-medium">
                                  +{formatNumber(chosenMembers.length - 5, locale)}
                                </span>
                              )}
                              {!readOnly && (
                                <span className="ms-1 grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
                                  <Plus aria-hidden className="size-3.5" />
                                </span>
                              )}
                            </span>
                          ) : (
                            <>
                              <UserRoundPlus aria-hidden className="size-4" />
                              {t('card.assign')}
                            </>
                          )}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-64">
                          <DropdownMenuLabel>{t('card.new.assignees')}</DropdownMenuLabel>
                          {members.map((m) => (
                            <DropdownMenuCheckboxItem
                              key={m.id}
                              checked={assignees.includes(m.id)}
                              onCheckedChange={() => setAssignees((all) => toggle(all, m.id))}
                              onSelect={(e) => e.preventDefault()}
                            >
                              <Avatar
                                className="size-6"
                                id={m.id}
                                name={m.name}
                                src={m.avatarUrl}
                              />
                              <span className="truncate" dir="auto">
                                {m.display}
                              </span>
                              {m.id === meId && (
                                <span className="text-xs text-muted-foreground">
                                  {t('card.new.me')}
                                </span>
                              )}
                            </DropdownMenuCheckboxItem>
                          ))}
                          {assignees.length > 0 && (
                            <DropdownMenuItem
                              className="mt-1 border-t rounded-t-none text-muted-foreground"
                              onSelect={() => setAssignees([])}
                            >
                              <X aria-hidden className="size-4" />
                              {t('card.clearAll')}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </Field>

                    <Field label={t('card.approvers')}>
                      <DropdownMenu dir={dir}>
                        <DropdownMenuTrigger
                          aria-label={t('card.approvers')}
                          className={cn(
                            chip,
                            chosenApprovers.length > 0 && 'bg-transparent px-0.5 hover:bg-muted',
                          )}
                          disabled={!canManageApprovers || loading}
                          title={
                            canManageApprovers
                              ? chosenApprovers.map((m) => m.display).join('، ') ||
                                t('card.approvers.hint')
                              : t('card.approvers.onlyAdmin')
                          }
                        >
                          {chosenApprovers.length ? (
                            <span className="flex items-center -space-x-1.5">
                              {chosenApprovers.slice(0, 5).map((m, i, all) => (
                                <span key={m.id} className="relative">
                                  <Avatar
                                    className="size-8"
                                    id={m.id}
                                    name={m.name}
                                    src={m.avatarUrl}
                                    tone={[i, all.length]}
                                  />
                                  {approvals.includes(m.id) && (
                                    <span className="absolute -end-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-success text-white ring-2 ring-background">
                                      <Check aria-hidden className="size-2.5" strokeWidth={3} />
                                    </span>
                                  )}
                                </span>
                              ))}
                            </span>
                          ) : (
                            <>
                              <UserRoundCheck aria-hidden className="size-4" />
                              {t('card.approvers.sameAsAssignees')}
                            </>
                          )}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-64">
                          <DropdownMenuLabel>{t('card.approvers')}</DropdownMenuLabel>
                          {members.map((m) => (
                            <DropdownMenuCheckboxItem
                              key={m.id}
                              checked={approvers.includes(m.id)}
                              onCheckedChange={() => setApprovers((all) => toggle(all, m.id))}
                              onSelect={(e) => e.preventDefault()}
                            >
                              <Avatar
                                className="size-6"
                                id={m.id}
                                name={m.name}
                                src={m.avatarUrl}
                              />
                              <span className="truncate" dir="auto">
                                {m.display}
                              </span>
                              {m.id === meId && (
                                <span className="text-xs text-muted-foreground">
                                  {t('card.new.me')}
                                </span>
                              )}
                            </DropdownMenuCheckboxItem>
                          ))}
                          {approvers.length > 0 && (
                            <DropdownMenuItem
                              className="mt-1 border-t rounded-t-none text-muted-foreground"
                              onSelect={() => setApprovers([])}
                            >
                              <X aria-hidden className="size-4" />
                              {t('card.clearAll')}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </Field>
                  </div>
                </Fold>
                {/* Phone: the fold toggle sits on its own divider row under every folded part, styled
                as a quiet link rather than a chip, so it never reads as one of the properties. */}
                {fold && (
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="h-px flex-1 bg-border" />
                    <button
                      aria-expanded={more}
                      className="flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                      onClick={() => setMore((v) => !v)}
                      type="button"
                    >
                      {more ? t('card.lessFields') : t('card.moreFields')}
                      <ChevronDown
                        aria-hidden
                        className={cn(
                          'size-3.5 transition-transform duration-300 motion-reduce:transition-none',
                          more && 'rotate-180',
                        )}
                      />
                    </button>
                    <span aria-hidden className="h-px flex-1 bg-border" />
                  </div>
                )}
              </header>

              <div className="flex flex-none flex-col gap-6 px-6 py-5 max-sm:gap-5 max-sm:px-4 max-sm:py-4">
                {loading ? (
                  <p className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                    <Loader2 aria-hidden className="size-4 animate-spin" />
                    {t('card.loading')}
                  </p>
                ) : (
                  <>
                    <Section icon={TextAlignStart} label={t('card.new.description')}>
                      <textarea
                        className="field-sizing-content min-h-24 w-full resize-none rounded-2xl bg-muted/50 px-4 py-3 text-sm leading-7 placeholder:text-muted-foreground/60"
                        data-shortcut="description"
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder={t('card.new.descriptionPlaceholder')}
                        readOnly={readOnly}
                        value={description}
                      />
                      <LinkPreviews delay={700} text={description} />
                    </Section>

                    <Section
                      action={
                        items.length > 0 && (
                          <span className="tabular-nums" dir="ltr">
                            {formatNumber(doneItems, locale)}/{formatNumber(items.length, locale)}
                          </span>
                        )
                      }
                      icon={ListChecks}
                      label={t('card.new.checklist')}
                    >
                      {items.length > 0 && (
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-300"
                            style={{ width: `${(doneItems / items.length) * 100}%` }}
                          />
                        </div>
                      )}
                      {items.length > 0 && (
                        <ul className="flex flex-col">
                          {items.map((item) => (
                            <li
                              key={item.key}
                              className="group flex min-h-10 items-center gap-3 rounded-xl px-2 text-sm hover:bg-muted/50"
                            >
                              <button
                                aria-pressed={item.done}
                                className={cn(
                                  'grid size-5 shrink-0 cursor-pointer place-items-center rounded-md border-2 transition-colors disabled:cursor-default',
                                  item.done
                                    ? 'border-success bg-success text-white'
                                    : 'border-muted-foreground/40 hover:border-success',
                                )}
                                disabled={readOnly}
                                onClick={() =>
                                  setItems((all) =>
                                    all.map((x) =>
                                      x.key === item.key ? { ...x, done: !x.done } : x,
                                    ),
                                  )
                                }
                                type="button"
                              >
                                {item.done && (
                                  <Check aria-hidden className="size-3.5" strokeWidth={3} />
                                )}
                              </button>
                              {editItem?.key === item.key ? (
                                <input
                                  aria-label={t('card.new.editItem')}
                                  autoFocus
                                  className="min-h-8 min-w-0 flex-1 rounded-lg bg-background px-2 text-sm outline-none ring-1 ring-border focus:ring-ring"
                                  dir="auto"
                                  maxLength={300}
                                  onBlur={commitEdit}
                                  onChange={(e) =>
                                    setEditItem({ key: item.key, text: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault()
                                      commitEdit()
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault()
                                      e.stopPropagation()
                                      setEditItem(null)
                                    }
                                  }}
                                  value={editItem.text}
                                />
                              ) : (
                                <span
                                  className={cn(
                                    'min-w-0 flex-1 [overflow-wrap:anywhere]',
                                    !readOnly && 'cursor-text',
                                    item.done &&
                                      'text-muted-foreground line-through decoration-foreground/30',
                                  )}
                                  onClick={() =>
                                    !readOnly && setEditItem({ key: item.key, text: item.text })
                                  }
                                >
                                  {item.text}
                                </span>
                              )}
                              {!readOnly && editItem?.key !== item.key && (
                                <button
                                  aria-label={t('card.new.editItem')}
                                  className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                                  onClick={() => setEditItem({ key: item.key, text: item.text })}
                                  type="button"
                                >
                                  <Pencil aria-hidden className="size-4" />
                                </button>
                              )}
                              {!readOnly && (
                                <button
                                  aria-label={t('card.new.removeItem')}
                                  className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-muted [@media(hover:none)]:opacity-100 hover:text-foreground focus-visible:opacity-100"
                                  onClick={() =>
                                    setItems((all) => all.filter((x) => x.key !== item.key))
                                  }
                                  type="button"
                                >
                                  <X aria-hidden className="size-4" />
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {!readOnly && (
                        <div className="flex items-center gap-2 rounded-xl bg-muted/50 ps-3 pe-1">
                          <Plus aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                          <input
                            aria-label={t('card.new.addItem')}
                            className="min-h-10 min-w-0 flex-1 bg-transparent text-sm placeholder:text-muted-foreground/70"
                            maxLength={300}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                addItem()
                              }
                            }}
                            placeholder={t('card.new.itemPlaceholder')}
                            value={draft}
                          />
                          {draft.trim() && (
                            <Button
                              className="h-8 rounded-lg"
                              onClick={addItem}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              {t('card.new.addItem')}
                            </Button>
                          )}
                        </div>
                      )}
                    </Section>

                    {(files.length > 0 || uploading.length > 0) && (
                      <div className="rounded-2xl border bg-muted/20 p-3.5">
                        <Section
                          action={
                            !readOnly && (
                              <Button
                                onClick={() => fileInput.current?.click()}
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                {t('card.attach.add')}
                              </Button>
                            )
                          }
                          icon={Paperclip}
                          label={t('card.attachments')}
                        >
                          <p className="ps-6 text-xs font-medium text-muted-foreground">
                            {t('card.attach.files')}
                          </p>
                          <ul className="flex flex-col gap-3">
                            {files.map((f) => {
                              const isImage = Boolean(f.mimeType?.startsWith('image/') && f.url)
                              const manage = !readOnly && canManageFile(f.id)
                              return (
                                <li key={f.id} className="flex items-center gap-3">
                                  <a
                                    className="relative grid h-14 w-[5.5rem] shrink-0 place-items-center overflow-hidden rounded-lg bg-muted"
                                    href={f.url ?? '#'}
                                    rel="noreferrer"
                                    target="_blank"
                                    title={f.name}
                                  >
                                    {isImage ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        alt={f.name}
                                        className="absolute inset-0 size-full object-cover"
                                        src={f.url!}
                                      />
                                    ) : (
                                      <FileBadge file={f.file} mimeType={f.mimeType} />
                                    )}
                                  </a>
                                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <AttachmentName
                                      editing={renaming === f.id}
                                      name={f.name}
                                      onEdit={(on) => setRenaming(on ? f.id : null)}
                                      onRename={(name) =>
                                        setFiles((all) =>
                                          all.map((x) => (x.id === f.id ? { ...x, name } : x)),
                                        )
                                      }
                                      readOnly={!manage}
                                    />
                                    {f.createdAt && (
                                      <p className="text-xs text-muted-foreground">
                                        {t('card.attach.added', {
                                          when: addedLabel(f.createdAt, locale),
                                        })}
                                      </p>
                                    )}
                                    {cover === f.id && (
                                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                        <ImageIcon aria-hidden className="size-3" />
                                        {t('card.attach.cover')}
                                      </p>
                                    )}
                                  </div>
                                  <a
                                    aria-label={t('card.attach.open')}
                                    className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                    href={f.url ?? '#'}
                                    rel="noreferrer"
                                    target="_blank"
                                    title={t('card.attach.open')}
                                  >
                                    <ExternalLink aria-hidden className="size-4" />
                                  </a>
                                  <DropdownMenu dir={dir} modal={false}>
                                    <DropdownMenuTrigger
                                      aria-label={t('card.attach.menu')}
                                      className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-muted/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                      title={t('card.attach.menu')}
                                    >
                                      <Ellipsis aria-hidden className="size-4" />
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-48">
                                      {manage && (
                                        <DropdownMenuItem onSelect={() => setRenaming(f.id)}>
                                          {t('card.attach.edit')}
                                        </DropdownMenuItem>
                                      )}
                                      <DropdownMenuItem
                                        onSelect={() => {
                                          // Mention the file in the new comment (name and link), then jump to the box.
                                          const link = f.url
                                            ? new URL(f.url, window.location.origin).href
                                            : ''
                                          setCommentDraft((d) => ({
                                            ...d,
                                            body: `${d.body}${d.body && !/\s$/.test(d.body) ? ' ' : ''}${link ? `[${f.name.replace(/[\[\]]/g, '')}](${link})` : f.name} `,
                                          }))
                                          requestAnimationFrame(() => {
                                            const el = document.querySelector<HTMLTextAreaElement>(
                                              '[data-shortcut="comment"]',
                                            )
                                            el?.scrollIntoView({ block: 'center' })
                                            el?.focus()
                                          })
                                        }}
                                      >
                                        {t('card.attach.comment')}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem asChild>
                                        <a download={f.file} href={f.url ?? '#'}>
                                          {t('card.attach.download')}
                                        </a>
                                      </DropdownMenuItem>
                                      {manage && isImage && (
                                        <DropdownMenuItem
                                          onSelect={() => setCover(cover === f.id ? null : f.id)}
                                        >
                                          {t(
                                            cover === f.id
                                              ? 'card.attach.removeCover'
                                              : 'card.attach.makeCover',
                                          )}
                                        </DropdownMenuItem>
                                      )}
                                      {manage && (
                                        <DropdownMenuItem
                                          className="text-destructive-foreground"
                                          onSelect={() => {
                                            setFiles((all) => all.filter((x) => x.id !== f.id))
                                            if (cover === f.id) setCover(null)
                                          }}
                                        >
                                          {t('card.attach.removeShort')}
                                        </DropdownMenuItem>
                                      )}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </li>
                              )
                            })}
                            {uploading.map((u) => (
                              <li key={u.key} className="flex items-center gap-3">
                                <div className="grid h-14 w-[5.5rem] shrink-0 place-items-center rounded-lg bg-muted">
                                  <Loader2
                                    aria-hidden
                                    className="size-5 animate-spin text-primary"
                                  />
                                </div>
                                <p
                                  className="min-w-0 flex-1 truncate text-sm text-muted-foreground"
                                  title={u.name}
                                >
                                  {t('card.attach.uploading')}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </Section>
                      </div>
                    )}
                    {!readOnly && files.length === 0 && uploading.length === 0 && (
                      <button
                        className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                        onClick={() => fileInput.current?.click()}
                        type="button"
                      >
                        <UploadCloud aria-hidden className="size-4" />
                        {t('card.attach.hint')}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            {editing && !loading && (
              <aside className="flex flex-col px-6 pb-5 lg:w-[24rem] lg:shrink-0 lg:overflow-y-auto lg:border-s lg:bg-muted/20 lg:py-5 max-sm:px-4 [scrollbar-width:thin]">
                <TaskComments
                  canComment={canEdit}
                  draft={commentDraft}
                  isAdmin={isAdmin}
                  meId={meId}
                  members={members}
                  onDraftChange={setCommentDraft}
                  taskId={taskId}
                />
              </aside>
            )}
          </div>

          {error && (
            <p
              className="mx-6 mb-2 max-sm:mx-4 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          {askScope && (
            <div className="mx-6 mb-2 max-sm:mx-4">
              <ScopeChoice
                following
                onCancel={() => setAskScope(false)}
                onPick={(only) => void save(undefined, only)}
                title={t('repeat.scope.edit')}
              />
            </div>
          )}
          <footer className="flex flex-col-reverse gap-2 border-t bg-muted/20 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:flex-row max-sm:items-center max-sm:bg-background max-sm:px-3 max-sm:pt-2.5 max-sm:pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            {editing &&
              (confirmDelete ? (
                <div
                  className="flex flex-wrap items-center gap-2 rounded-xl bg-destructive/10 px-3 py-1.5 sm:me-auto"
                  role="alert"
                >
                  <span className="text-sm font-semibold text-destructive">
                    {files.length ? t('card.delete.confirmFiles') : t('card.delete.confirm')}
                  </span>
                  <Button
                    className="h-9 rounded-lg"
                    disabled={deleting}
                    onClick={() => void remove()}
                    type="button"
                    variant="destructive"
                  >
                    {deleting && <Loader2 aria-hidden className="size-4 animate-spin" />}
                    {t('card.delete.yes')}
                  </Button>
                  <Button
                    className="h-9 rounded-lg"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    type="button"
                    variant="ghost"
                  >
                    {t('common.cancel')}
                  </Button>
                </div>
              ) : (
                <span className="flex flex-col gap-2 sm:me-auto sm:flex-row sm:items-center max-sm:hidden">
                  <span
                    title={canDelete || loading ? undefined : t('card.delete.onlyCreatorOrAdmin')}
                  >
                    <Button
                      aria-label={t('card.delete')}
                      className="h-11 w-full rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 sm:w-auto"
                      disabled={!canDelete || pending}
                      onClick={() => setConfirmDelete(true)}
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden className="size-4" />
                      {t('card.delete')}
                    </Button>
                  </span>
                  {!readOnly && !archived && (
                    <Button
                      aria-pressed={pinned}
                      className="h-11 w-full rounded-xl text-muted-foreground hover:bg-primary/10 hover:text-primary sm:w-auto"
                      disabled={loading || pending || pinning}
                      onClick={() => void togglePinned()}
                      type="button"
                      variant="ghost"
                    >
                      {pinning ? (
                        <Loader2 aria-hidden className="size-4 animate-spin" />
                      ) : pinned ? (
                        <PinOff aria-hidden className="size-4" />
                      ) : (
                        <Pin aria-hidden className="size-4" />
                      )}
                      {t(pinned ? 'card.unpin' : 'card.pin')}
                    </Button>
                  )}
                  {!readOnly && (
                    <Button
                      className="h-11 w-full rounded-xl text-muted-foreground hover:bg-primary/10 hover:text-primary sm:w-auto"
                      disabled={loading || pending || archiving}
                      onClick={() => void toggleArchived()}
                      type="button"
                      variant="ghost"
                    >
                      {archiving ? (
                        <Loader2 aria-hidden className="size-4 animate-spin" />
                      ) : archived ? (
                        <ArchiveRestore aria-hidden className="size-4" />
                      ) : (
                        <Archive aria-hidden className="size-4" />
                      )}
                      {t(archived ? 'card.unarchive' : 'card.archive')}
                    </Button>
                  )}
                  {canMoveOut && (
                    <Button
                      className="h-11 w-full rounded-xl text-muted-foreground hover:bg-primary/10 hover:text-primary sm:w-auto"
                      disabled={loading || pending}
                      onClick={() => setMoving(true)}
                      type="button"
                      variant="ghost"
                    >
                      <ArrowLeftRight aria-hidden className="size-4" />
                      {t('card.move')}
                    </Button>
                  )}
                </span>
              ))}
            <Button
              className="h-11 rounded-xl max-sm:hidden"
              onClick={requestClose}
              type="button"
              variant="ghost"
            >
              {t('common.cancel')}
            </Button>
            {!readOnly && (
              <Button
                className="h-11 rounded-xl px-6 shadow-sm max-sm:h-12 max-sm:flex-1"
                disabled={!title.trim() || !dirty || pending || loading || uploading.length > 0}
                type="submit"
              >
                {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
                {pending
                  ? t(editing ? 'common.saving' : 'card.new.creating')
                  : t(editing ? 'card.edit.save' : 'card.new.create')}
              </Button>
            )}
          </footer>
        </form>
        {editing && (
          <TaskHistoryDialog
            onOpenChange={setHistory}
            open={history}
            taskId={taskId}
            title={title}
          />
        )}
        {editing && canMoveOut && (
          <MoveDialog
            currentProjectId={projectId}
            onMove={(target) => save(target)}
            onOpenChange={setMoving}
            open={moving}
            pending={pending}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
