'use client'

import {
  ArrowLeftRight,
  Check,
  Flag,
  History,
  ListChecks,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Tag,
  TextAlignStart,
  Trash2,
  UploadCloud,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { type CardDestination, cardDestinations, moveTask } from '@/app/(app)/cardActions'
import { Avatar } from '@/components/shell/Avatar'
import { COLORS } from '@/components/shell/CreateDialogs'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatNumber } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { DuePicker } from './DuePicker'
import { TaskHistoryDialog } from './TaskHistory'
import {
  asPriority,
  type Priority,
  PRIORITIES,
  PRIORITY_CHIP,
  PRIORITY_DOT,
  PRIORITY_LABEL,
} from './priority'
import { FileBadge } from './fileKind'

export type BoardMember = {
  avatarUrl: null | string
  display: string
  id: number
  name: null | string
}
export type BoardLabel = { color: string; id: number; name: string }

type Item = { done: boolean; id?: string; key: number; text: string }
/** `name` is the card's display name for the file; `file` is the stored filename (for download). */
type Attachment = {
  file: string
  id: number
  mimeType: null | string
  name: string
  url: null | string
}
type Uploading = { key: number; name: string }

/** "report.final.pdf" → "report.final"; names without an extension stay as they are. */
const baseName = (filename: string) => filename.replace(/\.[^./\\]{1,8}$/, '') || filename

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
        className="m-1 h-8 w-[calc(100%-0.5rem)] rounded-lg border border-primary/40 bg-background px-2 text-xs font-medium outline-none focus:ring-2 focus:ring-primary/20"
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
    <div className="flex flex-1 items-start gap-1 ps-2 pe-1">
      <p
        className="min-w-0 flex-1 py-2 text-xs leading-5 font-medium break-words [overflow-wrap:anywhere]"
        dir="auto"
        title={name}
      >
        {name}
      </p>
      {!readOnly && (
        <button
          aria-label={t('card.attach.rename')}
          className="mt-1 grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-primary"
          onClick={() => onEdit(true)}
          title={t('card.attach.rename')}
          type="button"
        >
          <Pencil aria-hidden className="size-3.5" />
        </button>
      )}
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
    <h3 className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
      <Icon aria-hidden className="size-4" />
      <span className="flex-1">{label}</span>
      {action}
    </h3>
    {children}
  </section>
)

const listColor = (color: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'

/** Where a card is moved: a list, in its own project or another one. */
type MoveTarget = { label: string; listId: number; projectId: number }

/**
 * Picks the project and list to move a card to; both start at the card's own. Moving saves the
 * card form first, then moves it (`moveTask`).
 */
const MoveDialog: React.FC<{
  current: { listId: number; projectId: number }
  onMove: (target: MoveTarget) => Promise<void> // eslint-disable-line no-unused-vars
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  pending: boolean
}> = ({ current, onMove, onOpenChange, open, pending }) => {
  const { dir, t } = useI18n()
  const [destinations, setDestinations] = useState<CardDestination[] | null>(null)
  const [projectId, setProjectId] = useState(current.projectId)
  const [listId, setListId] = useState(current.listId)

  useEffect(() => {
    if (!open) return
    setProjectId(current.projectId)
    setListId(current.listId)
    if (destinations) return
    cardDestinations()
      .then(setDestinations)
      .catch(() => setDestinations([]))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const project = destinations?.find((p) => p.id === projectId)
  const target = project?.lists.find((l) => l.id === listId)
  const unchanged = projectId === current.projectId && listId === current.listId

  const pickProject = (value: string) => {
    const id = Number(value)
    setProjectId(id)
    // Back in the card's own project: its current list; elsewhere: the first list.
    const lists = destinations?.find((p) => p.id === id)?.lists ?? []
    setListId(id === current.projectId ? current.listId : (lists[0]?.id ?? 0))
  }

  const confirm = () => {
    if (!project || !target || unchanged || pending) return
    void onMove({
      label: projectId === current.projectId ? target.title : `${project.name} / ${target.title}`,
      listId: target.id,
      projectId: project.id,
    })
  }

  const dot = (color: null | string) => (
    <span
      aria-hidden
      className="size-2.5 shrink-0 rounded-full"
      style={{ background: listColor(color) }}
    />
  )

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
              <span className="text-sm font-medium text-foreground/80">
                {t('card.move.project')}
              </span>
              <Select dir={dir} onValueChange={pickProject} value={String(projectId)}>
                <SelectTrigger
                  aria-label={t('card.move.project')}
                  className="mb-0 h-11 w-full rounded-xl"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {destinations.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {dot(p.color)}
                      <span dir="auto">{p.name}</span>
                      {p.id === current.projectId && (
                        <span className="text-xs text-muted-foreground">
                          ({t('card.move.current')})
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground/80">{t('card.move.list')}</span>
              <Select
                dir={dir}
                disabled={!project?.lists.length}
                onValueChange={(v) => setListId(Number(v))}
                value={target ? String(target.id) : undefined}
              >
                <SelectTrigger
                  aria-label={t('card.move.list')}
                  className="mb-0 h-11 w-full rounded-xl"
                >
                  <SelectValue placeholder={t('card.move.noLists')} />
                </SelectTrigger>
                <SelectContent>
                  {(project?.lists ?? []).map((l) => (
                    <SelectItem key={l.id} value={String(l.id)}>
                      {dot(l.color)}
                      <span dir="auto">{l.title}</span>
                      {l.id === current.listId && (
                        <span className="text-xs text-muted-foreground">
                          ({t('card.move.currentList')})
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {projectId !== current.projectId && (
              <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs leading-6 text-amber-700 dark:text-amber-300">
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
            disabled={!target || unchanged || pending}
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
  'flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:cursor-default disabled:hover:text-muted-foreground'

/**
 * A card's form, to create one (no `taskId`) or to open and edit one. Properties sit in a row of
 * chips under the title; description, checklist and attachments follow. Files are attached with
 * the paperclip, by dropping them on the form, or by pasting them (Ctrl+V).
 */
export const CardDialog: React.FC<{
  canEdit: boolean
  canManageLabels: boolean
  /** Checklist items can be ticked only by the card's assignees (server rule). */
  canTick: boolean
  labels: BoardLabel[]
  list: { color: string; id: number; title: string }
  meId: number
  members: BoardMember[]
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  projectId: number
  taskId?: number
}> = ({
  canEdit,
  canManageLabels,
  canTick,
  labels: projectLabels,
  list,
  meId,
  members,
  onOpenChange,
  projectId,
  taskId,
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const editing = taskId !== undefined
  const amMember = members.some((m) => m.id === meId)

  const [loading, setLoading] = useState(editing)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [checklist, setChecklist] = useState<{ id?: string; title: string } | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [draft, setDraft] = useState('')
  const [assignees, setAssignees] = useState<number[]>(editing || !amMember ? [] : [meId])
  const [labels, setLabels] = useState<number[]>([])
  const [extraLabels, setExtraLabels] = useState<BoardLabel[]>([])
  const [labelDraft, setLabelDraft] = useState('')
  const [due, setDue] = useState<null | string>(null)
  const [priority, setPriority] = useState<Priority>('medium')
  const [files, setFiles] = useState<Attachment[]>([])
  const [uploading, setUploading] = useState<Uploading[]>([])
  const [renaming, setRenaming] = useState<null | number>(null)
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
        setLabels(relIds(doc.labels))
        setDue((doc.dueDate as null | string) ?? null)
        setPriority(asPriority(doc.priority))
        const creator = doc.createdBy as { id?: number } | null | number | undefined
        setCreatorId(typeof creator === 'object' ? (creator?.id ?? null) : (creator ?? null))
        const names = (doc.attachmentNames ?? {}) as Record<string, string>
        setFiles(
          (
            (doc.attachments ?? []) as (
              { filename?: string; id: number; mimeType?: string; url?: string } | number
            )[]
          )
            .filter(
              (f): f is { filename?: string; id: number; mimeType?: string; url?: string } =>
                typeof f === 'object' && !!f,
            )
            .map((f) => ({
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

  const allLabels = useMemo(() => [...projectLabels, ...extraLabels], [projectLabels, extraLabels])
  const chosenMembers = members.filter((m) => assignees.includes(m.id))
  const chosenLabels = allLabels.filter((l) => labels.includes(l.id))
  const toggle = (ids: number[], id: number) =>
    ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  const doneItems = items.filter((i) => i.done).length

  const addItem = () => {
    const text = draft.trim()
    if (!text) return
    setItems((all) => [...all, { done: false, key: nextKey.current++, text }])
    setDraft('')
  }

  const createLabel = async () => {
    const name = labelDraft.trim()
    if (!name) return
    try {
      const color = COLORS[(projectLabels.length + extraLabels.length) % COLORS.length]!
      const { doc } = await request(
        'labels',
        json('POST', { color, name, project: projectId }),
        t('common.error'),
      )
      const id = doc?.id as number | undefined
      if (!id) return
      setExtraLabels((all) => [...all, { color, id, name }])
      setLabels((all) => [...all, id])
      setLabelDraft('')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    }
  }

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
          if (pasted) setRenaming(doc.id as number)
        }
      } catch {
        toast.error(t('card.attach.failed', { name }))
      } finally {
        setUploading((all) => all.filter((u) => u.key !== key))
      }
    }
  }

  // Only whoever made the card may delete it (the server enforces the same rule).
  const canDelete = editing && !loading && creatorId !== null && creatorId === meId

  const remove = async () => {
    if (!canDelete || deleting) return
    setDeleting(true)
    setError(null)
    try {
      await request(`tasks/${taskId}`, { method: 'DELETE' }, t('card.delete.failed'))
      toast.success(t('card.delete.done'))
      onOpenChange(false)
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
      assignees,
      attachmentNames: Object.fromEntries(files.map((f) => [String(f.id), f.name])),
      attachments: files.map((f) => f.id),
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
      dueDate: due,
      labels,
      priority,
      title: title.trim(),
    }
  }

  // What the card looked like when opened: Save stays off until something differs, and the
  // "saved" toast can put it back (Undo).
  const baseline = useRef<null | ReturnType<typeof buildData>>(null)
  const [baselineJson, setBaselineJson] = useState<null | string>(null)
  useEffect(() => {
    if (!editing || loading) return
    baseline.current = buildData()
    setBaselineJson(JSON.stringify(baseline.current))
  }, [loading]) // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !editing || baselineJson === null || JSON.stringify(buildData()) !== baselineJson

  const undo = async (data: ReturnType<typeof buildData>) => {
    try {
      await request(`tasks/${taskId}`, json('PATCH', data), t('card.undo.failed'))
      toast.success(t('card.undo.done'))
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('card.undo.failed'))
    }
  }

  const save = async (target?: MoveTarget) => {
    if (!title.trim() || pending || readOnly || uploading.length || (!target && !dirty)) return
    setPending(true)
    setError(null)
    const data = buildData()
    try {
      if (editing) {
        await request(`tasks/${taskId}`, json('PATCH', data), t('common.error'))
        if (target) {
          const result = await moveTask(taskId, target.projectId, target.listId)
          if (result.error) throw new Error(result.error)
        }
      } else
        await request(
          'tasks',
          json('POST', { ...data, list: list.id, project: projectId }),
          t('common.error'),
        )
      const before = baseline.current
      if (target) toast.success(t('card.move.done', { list: target.label }))
      else if (editing && before)
        toast.success(t('card.edit.saved'), {
          action: { label: t('card.undo'), onClick: () => void undo(before) },
          duration: 8000,
        })
      else toast.success(t(editing ? 'card.edit.saved' : 'card.new.created'))
      setMoving(false)
      onOpenChange(false)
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

  return (
    // Radix's own close requests (outside clicks, Escape, focus leaving for a picker) are ignored:
    // only the Save and Cancel buttons below close the form.
    <Dialog onOpenChange={() => undefined} open>
      <DialogContent
        className="max-h-[92dvh] gap-0 overflow-hidden rounded-3xl border-none p-0 shadow-2xl sm:max-w-2xl"
        dir={dir}
        // Only Save or Cancel closes the form, so a stray click or key never loses what was typed.
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        showCloseButton={false}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false)
        }}
        onDragOver={(e) => {
          if (readOnly || !e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDropping(true)
        }}
        onDrop={(e) => {
          if (readOnly || !e.dataTransfer.files.length) return
          e.preventDefault()
          setDropping(false)
          void upload([...e.dataTransfer.files])
        }}
        onPaste={(e) => {
          // Text pastes into the fields as usual; only files become attachments.
          const pasted = [...e.clipboardData.files]
          if (!pasted.length || readOnly) return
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

        <form className="flex max-h-[92dvh] flex-col" noValidate onSubmit={submit}>
          <header
            className="flex flex-col gap-3 px-6 pt-5 pb-4"
            style={{
              background: `linear-gradient(180deg, color-mix(in oklch, ${list.color} 18%, transparent), transparent)`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="flex w-fit max-w-full min-w-0 items-center rounded-full px-2.5 py-1 text-[0.7rem] font-bold text-white"
                style={{ background: list.color }}
              >
                <span className="truncate" dir="auto">
                  {list.title}
                </span>
              </span>
              {editing && (
                <button
                  aria-label={t('history.open')}
                  className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background/70 hover:text-primary disabled:opacity-40"
                  disabled={loading}
                  onClick={() => setHistory(true)}
                  title={t('history.open')}
                  type="button"
                >
                  <History aria-hidden className="size-4" />
                </button>
              )}
            </div>
            <DialogTitle className="sr-only">
              {t(editing ? 'card.edit.title' : 'card.new.title')}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {t('card.new.in', { list: list.title })}
            </DialogDescription>
            <textarea
              aria-label={t('card.new.name')}
              autoFocus={!editing}
              className="field-sizing-content min-h-9 w-full resize-none border-none bg-transparent text-xl leading-8 font-extrabold tracking-tight placeholder:text-muted-foreground/45"
              disabled={loading}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault()
              }}
              placeholder={t('card.new.namePlaceholder')}
              readOnly={readOnly}
              rows={1}
              value={title}
            />

            {/* Properties as chips: people, priority, due date, attachments, then labels. */}
            <div className="flex flex-wrap items-center gap-2">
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
                    <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
                      {chosenMembers.slice(0, 5).map((m) => (
                        <Avatar
                          key={m.id}
                          className="size-8"
                          id={m.id}
                          name={m.name}
                          src={m.avatarUrl}
                        />
                      ))}
                      {chosenMembers.length > 5 && (
                        <span className="grid size-8 place-items-center rounded-full bg-muted text-[0.65rem] font-bold">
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
                      <Avatar className="size-6" id={m.id} name={m.name} src={m.avatarUrl} />
                      <span className="truncate" dir="auto">
                        {m.display}
                      </span>
                      {m.id === meId && (
                        <span className="text-xs text-muted-foreground">{t('card.new.me')}</span>
                      )}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu dir={dir}>
                <DropdownMenuTrigger
                  aria-label={`${t('ptasks.priority')}: ${t(PRIORITY_LABEL[priority])}`}
                  className={cn(chip, PRIORITY_CHIP[priority], 'disabled:hover:text-current')}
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
                      <span
                        aria-hidden
                        className={cn('size-2.5 shrink-0 rounded-full', PRIORITY_DOT[p])}
                      />
                      <span className="flex-1">{t(PRIORITY_LABEL[p])}</span>
                      {p === priority && <Check aria-hidden className="text-primary" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <DuePicker disabled={readOnly || loading} onChange={setDue} value={due} />

              {!readOnly && (
                <>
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
                </>
              )}

              {chosenLabels.map((l) => (
                <button
                  key={l.id}
                  className="flex min-h-7 cursor-pointer items-center gap-1 rounded-full py-1 ps-2.5 pe-2 text-xs font-bold text-white disabled:cursor-default"
                  disabled={readOnly}
                  onClick={() => setLabels((all) => all.filter((x) => x !== l.id))}
                  style={{ background: l.color }}
                  title={l.name}
                  type="button"
                >
                  {l.name}
                  {!readOnly && <X aria-hidden className="size-3 opacity-80" />}
                </button>
              ))}
              {!readOnly && (
                <DropdownMenu dir={dir}>
                  <DropdownMenuTrigger
                    aria-label={t('card.label')}
                    className={chip}
                    disabled={loading}
                  >
                    <Tag aria-hidden className="size-4" />
                    {chosenLabels.length ? (
                      <Plus aria-hidden className="size-3.5" />
                    ) : (
                      t('card.label')
                    )}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuLabel>{t('card.new.labels')}</DropdownMenuLabel>
                    {allLabels.map((l) => (
                      <DropdownMenuCheckboxItem
                        key={l.id}
                        checked={labels.includes(l.id)}
                        onCheckedChange={() => setLabels((all) => toggle(all, l.id))}
                        onSelect={(e) => e.preventDefault()}
                      >
                        <span
                          aria-hidden
                          className="size-3 shrink-0 rounded-full"
                          style={{ background: l.color }}
                        />
                        <span className="truncate">{l.name}</span>
                      </DropdownMenuCheckboxItem>
                    ))}
                    {canManageLabels && (
                      <>
                        {allLabels.length > 0 && <DropdownMenuSeparator />}
                        <div
                          className="flex items-center gap-1 p-1"
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <input
                            aria-label={t('card.new.addLabel')}
                            className="h-9 min-w-0 flex-1 rounded-lg bg-muted px-2.5 text-sm"
                            maxLength={40}
                            onChange={(e) => setLabelDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                void createLabel()
                              }
                            }}
                            placeholder={t('card.new.newLabel')}
                            value={labelDraft}
                          />
                          <button
                            aria-label={t('card.new.addLabel')}
                            className="grid size-9 cursor-pointer place-items-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40"
                            disabled={!labelDraft.trim()}
                            onClick={() => void createLabel()}
                            type="button"
                          >
                            <Check aria-hidden className="size-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5 [scrollbar-width:thin]">
            {loading ? (
              <p className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 aria-hidden className="size-4 animate-spin" />
                {t('card.loading')}
              </p>
            ) : (
              <>
                {readOnly && (
                  <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
                    {t('card.edit.readOnly')}
                  </p>
                )}
                <Section icon={TextAlignStart} label={t('card.new.description')}>
                  <textarea
                    className="field-sizing-content min-h-24 w-full resize-none rounded-2xl bg-muted/50 px-4 py-3 text-sm leading-7 placeholder:text-muted-foreground/60"
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('card.new.descriptionPlaceholder')}
                    readOnly={readOnly}
                    value={description}
                  />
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
                        className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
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
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : 'border-muted-foreground/40 hover:border-emerald-500',
                            )}
                            disabled={readOnly || !editing || !canTick}
                            onClick={() =>
                              setItems((all) =>
                                all.map((x) => (x.key === item.key ? { ...x, done: !x.done } : x)),
                              )
                            }
                            type="button"
                          >
                            {item.done && (
                              <Check aria-hidden className="size-3.5" strokeWidth={3} />
                            )}
                          </button>
                          <span
                            className={cn(
                              'min-w-0 flex-1 [overflow-wrap:anywhere]',
                              item.done &&
                                'text-muted-foreground line-through decoration-foreground/30',
                            )}
                          >
                            {item.text}
                          </span>
                          {!readOnly && (
                            <button
                              aria-label={t('card.new.removeItem')}
                              className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100"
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
                  <Section icon={Paperclip} label={t('card.attachments')}>
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
                      {files.map((f) => (
                        <li
                          key={f.id}
                          className="group relative flex flex-col overflow-hidden rounded-xl bg-muted/50"
                        >
                          <a
                            className="block"
                            download={f.file}
                            href={f.url ?? '#'}
                            rel="noreferrer"
                            target="_blank"
                            title={f.name}
                          >
                            <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-muted">
                              {f.mimeType?.startsWith('image/') && f.url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  alt={f.name}
                                  className="absolute inset-0 size-full object-cover"
                                  src={f.url}
                                />
                              ) : (
                                <FileBadge file={f.file} mimeType={f.mimeType} />
                              )}
                            </div>
                          </a>
                          <AttachmentName
                            editing={renaming === f.id}
                            name={f.name}
                            onEdit={(on) => setRenaming(on ? f.id : null)}
                            onRename={(name) =>
                              setFiles((all) =>
                                all.map((x) => (x.id === f.id ? { ...x, name } : x)),
                              )
                            }
                            readOnly={readOnly}
                          />
                          {!readOnly && (
                            <button
                              aria-label={t('card.attach.remove')}
                              className="absolute end-1.5 top-1.5 grid size-7 cursor-pointer place-items-center rounded-full bg-background/90 text-muted-foreground opacity-0 shadow transition group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
                              onClick={() => setFiles((all) => all.filter((x) => x.id !== f.id))}
                              type="button"
                            >
                              <X aria-hidden className="size-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                      {uploading.map((u) => (
                        <li key={u.key} className="overflow-hidden rounded-xl bg-muted/50">
                          <div className="grid aspect-[4/3] place-items-center bg-muted">
                            <Loader2 aria-hidden className="size-6 animate-spin text-primary" />
                          </div>
                          <p
                            className="px-2 py-2 text-xs leading-5 break-words text-muted-foreground [overflow-wrap:anywhere]"
                            title={u.name}
                          >
                            {t('card.attach.uploading')}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </Section>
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

          {error && (
            <p
              className="mx-6 mb-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          <footer className="flex flex-col-reverse gap-2 border-t bg-muted/20 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end">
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
                <span className="flex flex-col gap-2 sm:me-auto sm:flex-row sm:items-center">
                  <span title={canDelete || loading ? undefined : t('card.delete.onlyCreator')}>
                    <Button
                      aria-label={t('card.delete')}
                      className="h-11 w-full rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40 sm:w-auto"
                      disabled={!canDelete || pending}
                      onClick={() => setConfirmDelete(true)}
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden className="size-4" />
                      {t('card.delete')}
                    </Button>
                  </span>
                  {!readOnly && (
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
              className="h-11 rounded-xl"
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              {t('common.cancel')}
            </Button>
            {!readOnly && (
              <Button
                className="h-11 rounded-xl px-6 shadow-md shadow-primary/20"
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
        {editing && !readOnly && (
          <MoveDialog
            current={{ listId: list.id, projectId }}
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
