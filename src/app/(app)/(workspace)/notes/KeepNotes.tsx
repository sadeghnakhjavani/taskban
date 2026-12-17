'use client'

import {
  Archive,
  ArchiveRestore,
  Bell,
  Check,
  ChevronDown,
  LayoutGrid,
  Lightbulb,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Rows3,
  Search,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  copyNote,
  createNote,
  createNoteLabel,
  deleteNoteLabel,
  deleteNotes,
  renameNoteLabel,
  setLinkHidden,
  updateNote,
} from '@/app/(app)/noteActions'
import { uploadMedia } from '@/components/board/mediaUpload'
import { ShareButton } from '@/components/shell/ShareDialog'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shell/Page'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, SheetHandle } from '@/components/ui/dialog'
import { FilterBar, filterPillOn, useFilterFold } from '@/components/ui/filter-bar'
import { PhoneToolbar } from '@/components/ui/phone-toolbar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { MessageKey } from '@/lib/i18n/messages'
import type { NoteDTO, NoteImage, NoteLabelDTO, NotePatch, NoteShare } from '@/lib/noteTypes'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { useHistoryLayer } from '@/utilities/useHistoryLayer'

import { newItemId } from './Checklist'
import { HandwritingPad } from './HandwritingPad'
import { type CardActions, NoteCard } from './NoteCard'
import { NoteBody, noteStyle } from './NoteParts'
import { ColorMenu, iconButton, NoteToolbar, useDateFormat } from './NoteToolbar'
import type { Recurrence } from '@/lib/recurrence'
import { strokesBounds } from '@/lib/drawing'

type View = { kind: 'archive' | 'notes' | 'reminders' | 'trash' } | { id: number; kind: 'label' }
type Snap = Pick<NoteDTO, 'content' | 'isList' | 'items' | 'title'>

const TRASH_DAYS = 7
/** A note's window and the shade behind it; on phones, a bottom sheet. */
const NOTE_BACKDROP =
  'fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 px-4 pt-[8vh] pb-8 max-sm:items-end max-sm:overflow-hidden max-sm:p-0 max-sm:pb-[var(--kb,0px)] dark:bg-black/60'
const NOTE_WINDOW =
  'relative animate-in fade-in-0 sm:zoom-in-95 flex max-h-[84vh] w-full max-w-[600px] flex-col rounded-lg border shadow-[0_4px_16px_rgba(0,0,0,.4)] duration-150 max-sm:max-h-[calc(92dvh-var(--kb,0px))] max-sm:max-w-none max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:pt-5 max-sm:pb-[env(safe-area-inset-bottom)] max-sm:duration-300 max-sm:slide-in-from-bottom'
/** A note made by the "+" menu while the notes page is open: the page adds it to its list. */
const NOTE_CREATED_EVENT = 'taskban:note-created'
const COL = 240
const GAP = 16

const parseView = (value: null | string): View => {
  if (value === 'archive' || value === 'reminders' || value === 'trash') return { kind: value }
  const label = /^label:(\d+)$/.exec(value ?? '')
  return label ? { id: Number(label[1]), kind: 'label' } : { kind: 'notes' }
}
const viewParam = (v: View) => (v.kind === 'label' ? `label:${v.id}` : v.kind === 'notes' ? null : v.kind)

/** A local reminder change: its time, its rule when given, and the next time as shown. */
const reminderPatch = (reminderAt: null | string, recurrence?: null | Recurrence): Partial<NoteDTO> => ({
  nextReminderAt: reminderAt,
  reminderAt,
  ...(recurrence !== undefined || !reminderAt ? { recurrence: reminderAt ? (recurrence ?? null) : null } : {}),
})

/** The server patch for a local change. */
const toPatch = (partial: Partial<NoteDTO>): NotePatch => {
  const patch: NotePatch = {}
  for (const key of ['title', 'content', 'items', 'isList', 'drawing', 'color', 'pinned', 'archived', 'labels', 'reminderAt', 'recurrence', 'order'] as const) {
    if (partial[key] !== undefined) (patch as Record<string, unknown>)[key] = partial[key]
  }
  if (partial.images) patch.images = partial.images.map((i) => i.id)
  if (partial.trashedAt !== undefined) patch.trashed = Boolean(partial.trashedAt)
  return patch
}

const isEmpty = (n: NoteDTO) => !n.title.trim() && !n.content.trim() && !n.items.some((i) => i.text.trim()) && !n.images.length && !n.drawing?.strokes.length

const textOf = (n: NoteDTO) => [n.title, n.content, ...n.items.map((i) => i.text), ...n.links.map((l) => l.title ?? '')].join(' ').toLocaleLowerCase()

/** Rough card height, to drop each card into the shortest column (Keep's masonry). */
const estimate = (n: NoteDTO, width: number) => {
  const perLine = Math.max(16, Math.floor(width / 7.5))
  const lines = (text: string) => text.split('\n').reduce((sum, p) => sum + Math.max(1, Math.ceil(p.length / perLine)), 0)
  let h = 56
  if (n.title) h += 28
  if (n.isList) {
    const open = n.items.filter((i) => !i.done)
    h += open.slice(0, 10).reduce((s, i) => s + 28 * lines(i.text), 0) + (open.length < n.items.length ? 36 : 0)
  } else if (n.content) h += Math.min(12, lines(n.content)) * 24
  for (let i = 0; i < n.images.length; i += 3) h += width / Math.min(3, n.images.length - i)
  const drawn = n.drawing && strokesBounds(n.drawing.strokes)
  if (drawn) h += Math.min(1, drawn.height / drawn.width) * width
  h += n.links.filter((l) => !l.hidden).length * 74
  if (n.labels.length || n.reminderAt) h += 32
  if (n.shares.length || !n.mine) h += 38
  return h
}

/** Undo/redo of the text of a note being edited; edits within a moment count as one step. */
const useHistory = (current: Snap | null, apply: (s: Snap) => void) => { // eslint-disable-line no-unused-vars
  const past = useRef<Snap[]>([])
  const future = useRef<Snap[]>([])
  const last = useRef(0)
  const [, rerender] = useState(0)
  const reset = useCallback(() => {
    past.current = []
    future.current = []
    rerender((n) => n + 1)
  }, [])
  const record = () => {
    if (!current) return
    const now = Date.now()
    if (now - last.current > 700) {
      past.current.push(current)
      future.current = []
      rerender((n) => n + 1)
    }
    last.current = now
  }
  const step = (from: React.MutableRefObject<Snap[]>, to: React.MutableRefObject<Snap[]>) => {
    const snap = from.current.pop()
    if (!snap || !current) return
    to.current.push(current)
    last.current = 0
    apply(snap)
    rerender((n) => n + 1)
  }
  return {
    canRedo: future.current.length > 0,
    canUndo: past.current.length > 0,
    record,
    redo: () => step(future, past),
    reset,
    undo: () => step(past, future),
  }
}

const toggledList = (n: NoteDTO): Partial<NoteDTO> =>
  n.isList
    ? { content: n.items.map((i) => i.text).join('\n'), isList: false, items: [] }
    : {
        content: '',
        isList: true,
        items: n.content
          .split('\n')
          .filter((l) => l.trim())
          .map((text) => ({ done: false, id: newItemId(), text })),
      }

/** Uploads pictures for a note; the ones that fail are reported and left out. */
const uploadImages = async (files: File[], t: ReturnType<typeof useI18n>['t']) => {
  const added: NoteImage[] = []
  const toastId = toast.loading(t('keep.uploading'))
  for (const file of files) {
    try {
      const { attachment } = await uploadMedia(file, file.name || 'image', (name) => t('keep.uploadFailed', { name }))
      if (attachment.url) added.push({ height: null, id: attachment.id, url: attachment.url, width: null })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    }
  }
  toast.dismiss(toastId)
  return added
}

export const KeepNotes: React.FC<{
  canCreate: boolean
  initialLabels: NoteLabelDTO[]
  initialNotes: NoteDTO[]
  me: Colleague
  people: Colleague[]
}> = ({ canCreate, initialLabels, initialNotes, me, people }) => {
  const { digits, dir, t } = useI18n()
  const fmt = useDateFormat()
  const [notes, setNotes] = useState(initialNotes)
  const [labels, setLabels] = useState(initialLabels)
  const [view, setViewState] = useState<View>({ kind: 'notes' })
  const [query, setQuery] = useState('')
  const [listLayout, setListLayout] = useState(false)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [openId, setOpenId] = useState<null | number>(null)
  const [editLabels, setEditLabels] = useState(false)
  const [confirm, setConfirm] = useState<null | { action: () => void; text: string }>(null)
  const [dragId, setDragId] = useState<null | number>(null)
  const notesRef = useRef(notes)
  notesRef.current = notes

  useEffect(() => {
    const onNew = (e: Event) => {
      const note = (e as CustomEvent<NoteDTO>).detail
      setNotes((list) => [note, ...list.filter((n) => n.id !== note.id)])
    }
    window.addEventListener(NOTE_CREATED_EVENT, onNew)
    return () => window.removeEventListener(NOTE_CREATED_EVENT, onNew)
  }, [])

  // View and layout survive reloads (URL and this browser).
  useEffect(() => {
    setViewState(parseView(new URLSearchParams(window.location.search).get('view')))
    try {
      setListLayout(localStorage.getItem('taskban-notes-layout') === 'list')
    } catch {}
  }, [])
  const setView = (v: View) => {
    setViewState(v)
    setSelected(new Set())
    setQuery('')
    const url = new URL(window.location.href)
    const param = viewParam(v)
    if (param) url.searchParams.set('view', param)
    else url.searchParams.delete('view')
    window.history.replaceState(null, '', url)
  }
  const toggleLayout = () => {
    setListLayout((v) => {
      try {
        localStorage.setItem('taskban-notes-layout', v ? 'grid' : 'list')
      } catch {}
      return !v
    })
  }

  // ---- Saving: local first, then the server (text is debounced, the rest goes at once) ----
  const pending = useRef(new Map<number, NotePatch>())
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const flush = useCallback(
    async (id: number) => {
      clearTimeout(timers.current.get(id))
      timers.current.delete(id)
      const patch = pending.current.get(id)
      if (!patch) return true
      pending.current.delete(id)
      const res = await updateNote(id, patch)
      if (res.error || !res.data) {
        toast.error(res.error ?? t('common.error'))
        return false
      }
      const saved = res.data
      setNotes((list) =>
        list.map((n) =>
          n.id === id
            ? { ...n, links: saved.links, updatedAt: saved.updatedAt, ...(patch.images ? { images: saved.images } : {}) }
            : n,
        ),
      )
      return true
    },
    [t],
  )

  useEffect(() => {
    const save = () => pending.current.forEach((_, id) => void flush(id))
    window.addEventListener('beforeunload', save)
    return () => window.removeEventListener('beforeunload', save)
  }, [flush])

  const change = useCallback(
    (id: number, partial: Partial<NoteDTO>, now = false) => {
      setNotes((list) => list.map((n) => (n.id === id ? { ...n, ...partial, updatedAt: new Date().toISOString() } : n)))
      pending.current.set(id, { ...pending.current.get(id), ...toPatch(partial) })
      clearTimeout(timers.current.get(id))
      if (now) void flush(id)
      else timers.current.set(id, setTimeout(() => void flush(id), 700))
    },
    [flush],
  )

  const undoToast = (key: MessageKey, undo: () => void) =>
    toast(t(key), { action: { label: t('keep.undo'), onClick: undo }, duration: 6000 })

  const get = (id: number) => notesRef.current.find((n) => n.id === id)

  const archive = (id: number) => {
    const n = get(id)
    if (!n) return
    const archived = !n.archived
    change(id, { archived, pinned: archived ? false : n.pinned }, true)
    undoToast(archived ? 'keep.archived' : 'keep.unarchived', () => change(id, { archived: n.archived, pinned: n.pinned }, true))
  }
  const trash = (id: number) => {
    if (openId === id) setOpenId(null)
    change(id, { pinned: false, trashedAt: new Date().toISOString() }, true)
    undoToast('keep.trashed', () => change(id, { trashedAt: null }, true))
  }
  const restore = (id: number) => {
    change(id, { trashedAt: null }, true)
    toast(t('keep.restored'))
  }
  const removeForever = (ids: number[]) =>
    setConfirm({
      action: async () => {
        const res = await deleteNotes(ids)
        const gone = new Set(res.data ?? [])
        setNotes((list) => list.filter((n) => !gone.has(n.id)))
        setSelected(new Set())
        if (openId && gone.has(openId)) setOpenId(null)
        if (res.error) toast.error(res.error)
      },
      text: t(ids.length > 1 ? 'keep.deleteForeverMany' : 'keep.deleteForeverOne'),
    })
  const pin = (id: number) => {
    const n = get(id)
    if (n) change(id, { archived: n.pinned ? n.archived : false, pinned: !n.pinned }, true)
  }
  const duplicate = async (id: number) => {
    await flush(id)
    const res = await copyNote(id)
    if (res.error || !res.data) return void toast.error(res.error ?? t('common.error'))
    setNotes((list) => [res.data!, ...list])
    toast(t('keep.copied'))
  }
  const addImages = async (id: number, files: File[]) => {
    const added = await uploadImages(files, t)
    if (!added.length) return []
    if (id) change(id, { images: [...(get(id)?.images ?? []), ...added] }, true)
    return added
  }
  const createLabel = async (name: string) => {
    const res = await createNoteLabel(name)
    if (res.error || !res.data) {
      toast.error(res.error ?? t('common.error'))
      return null
    }
    setLabels((list) => [...list, res.data!].sort((a, b) => a.name.localeCompare(b.name)))
    return res.data
  }
  const hideLink = async (id: number, url: string) => {
    setNotes((list) => list.map((n) => (n.id === id ? { ...n, links: n.links.map((l) => (l.url === url ? { ...l, hidden: true } : l)) } : n)))
    const res = await setLinkHidden(id, url, true)
    if (res.error) toast.error(res.error)
  }

  const actionsFor = (n: NoteDTO): CardActions => ({
    onArchive: () => archive(n.id),
    onColor: (color) => change(n.id, { color }, true),
    onCopy: () => void duplicate(n.id),
    onCreateLabel: createLabel,
    onDeleteForever: () => removeForever([n.id]),
    onImages: (files) => void addImages(n.id, files),
    onLabels: (ids) => change(n.id, { labels: ids }, true),
    onPin: () => pin(n.id),
    onReminder: (reminderAt, recurrence) => change(n.id, reminderPatch(reminderAt, recurrence), true),
    onRestore: () => restore(n.id),
    onShares: (rows: NoteShare[]) => change(n.id, { shares: rows }),
    onToggleItem: (itemId) => change(n.id, { items: n.items.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)) }, true),
    onToggleList: () => change(n.id, toggledList(n), true),
    onTrash: () => trash(n.id),
  })

  // ---- What the current view shows ----
  const q = query.trim().toLocaleLowerCase()
  const labelName = (id: number) => labels.find((l) => l.id === id)?.name ?? ''
  const visible = useMemo(() => {
    const live = notes.filter((n) => !n.trashedAt)
    if (q) return live.filter((n) => textOf(n).includes(q) || n.labels.some((id) => labelName(id).toLocaleLowerCase().includes(q)))
    switch (view.kind) {
      case 'trash':
        return notes.filter((n) => n.trashedAt)
      case 'archive':
        return live.filter((n) => n.archived)
      case 'reminders':
        return live.filter((n) => n.reminderAt)
      case 'label':
        return live.filter((n) => n.labels.includes(view.id))
      default:
        return live.filter((n) => !n.archived)
    }
  }, [notes, view, q, labels]) // eslint-disable-line react-hooks/exhaustive-deps

  const byOrder = (a: NoteDTO, b: NoteDTO) => b.order - a.order
  const sections: { key: string; notes: NoteDTO[]; title?: string }[] = (() => {
    if (view.kind === 'trash' && !q) return [{ key: 'trash', notes: [...visible].sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? '')) }]
    if (view.kind === 'reminders' && !q) {
      const now = Date.now()
      // A repeating reminder sorts by its next time.
      const at = (n: NoteDTO) => new Date(n.nextReminderAt ?? n.reminderAt!).getTime()
      return [
        { key: 'upcoming', notes: visible.filter((n) => at(n) >= now).sort((a, b) => at(a) - at(b)), title: t('keep.upcoming') },
        { key: 'sent', notes: visible.filter((n) => at(n) < now).sort((a, b) => at(b) - at(a)), title: t('keep.sent') },
      ]
    }
    if (view.kind === 'archive' && !q) return [{ key: 'archive', notes: [...visible].sort(byOrder) }]
    const active = visible.filter((n) => !n.archived)
    const pinned = active.filter((n) => n.pinned).sort(byOrder)
    const others = active.filter((n) => !n.pinned).sort(byOrder)
    const archived = visible.filter((n) => n.archived).sort(byOrder)
    return [
      { key: 'pinned', notes: pinned, title: t('keep.pinned') },
      { key: 'others', notes: others, title: pinned.length ? t('keep.others') : undefined },
      { key: 'archived', notes: archived, title: t('keep.nav.archive') },
    ]
  })().filter((s) => s.notes.length)

  // ---- Masonry ----
  const gridRef = useRef<HTMLDivElement>(null)
  const filterFold = useFilterFold()
  const [newAsk, setNewAsk] = useState(false)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = gridRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const layout = (() => {
    if (listLayout || width < 360) return { cols: 1, colWidth: Math.min(width, 600) }
    if (width < 2 * COL + GAP) return { cols: 2, colWidth: (width - GAP) / 2 }
    const cols = Math.max(1, Math.floor((width + GAP) / (COL + GAP)))
    return { cols, colWidth: COL }
  })()
  const columnsOf = (list: NoteDTO[]) => {
    const cols: NoteDTO[][] = Array.from({ length: layout.cols }, () => [])
    const heights = new Array<number>(layout.cols).fill(0)
    for (const n of list) {
      const i = heights.indexOf(Math.min(...heights))
      cols[i]!.push(n)
      heights[i]! += estimate(n, layout.colWidth) + GAP
    }
    return cols
  }

  const dropOn = (target: NoteDTO, list: NoteDTO[]) => {
    const moving = dragId === null ? null : get(dragId)
    setDragId(null)
    if (!moving || moving.id === target.id || moving.pinned !== target.pinned) return
    const rest = list.filter((n) => n.id !== moving.id)
    const at = rest.findIndex((n) => n.id === target.id)
    const from = list.findIndex((n) => n.id === moving.id)
    const index = from < list.findIndex((n) => n.id === target.id) ? at + 1 : at
    const above = rest[index - 1]?.order
    const below = rest[index]?.order
    const order = above === undefined ? (below ?? Date.now()) + 1000 : below === undefined ? above - 1000 : (above + below) / 2
    change(moving.id, { order }, true)
  }

  // ---- Selection ----
  const selecting = selected.size > 0
  const toggleSelect = (id: number) =>
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const selectedNotes = notes.filter((n) => selected.has(n.id))
  const bulk = (partial: Partial<NoteDTO>) => {
    for (const n of selectedNotes) if (n.canEdit) change(n.id, partial, true)
  }
  useEffect(() => {
    if (!selecting) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(new Set())
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selecting])

  const open = openId === null ? null : (notes.find((n) => n.id === openId) ?? null)

  const activeLabel = view.kind === 'label' ? labels.find((l) => l.id === view.id) : undefined

  const emptyState = (() => {
    if (q) return { icon: Search, text: t('keep.noResults') }
    switch (view.kind) {
      case 'archive':
        return { icon: Archive, text: t('keep.empty.archive') }
      case 'trash':
        return { icon: Trash2, text: t('keep.empty.trash') }
      case 'reminders':
        return { icon: Bell, text: t('keep.empty.reminders') }
      case 'label':
        return { icon: Tag, text: t('keep.empty.label') }
      default:
        return { icon: Lightbulb, text: t('keep.empty.notes') }
    }
  })()
  const labelsMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            'flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-full border bg-card px-3 text-[0.8125rem] font-medium transition-colors hover:bg-muted/60 sm:w-auto sm:max-w-56 sm:flex-none',
            view.kind === 'label' && filterPillOn,
          )}
          type="button"
        >
          <Tag aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate" dir="auto">{activeLabel?.name ?? t('keep.labels')}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56">
        {labels.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">{t('keep.noLabels')}</p>}
        {labels.map((l) => (
          <DropdownMenuItem
            className={cn('min-h-10', view.kind === 'label' && view.id === l.id && 'bg-primary/10 text-primary')}
            key={l.id}
            onSelect={() => setView(view.kind === 'label' && view.id === l.id ? { kind: 'notes' } : { id: l.id, kind: 'label' })}
          >
            <Tag aria-hidden className="size-4" />
            <span className="truncate" dir="auto">{l.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-10" onSelect={() => setEditLabels(true)}>
          <Pencil aria-hidden className="size-4" />
          {t('keep.editLabels')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const viewSwitch = (
    <div className="flex h-9 items-center gap-0.5 rounded-full border bg-card p-0.5" role="group">
      {(
        [
          ['notes', Lightbulb, 'keep.nav.notes'],
          ['reminders', Bell, 'keep.nav.reminders'],
        ] as const
      ).map(([kind, Icon, key]) => (
        <button
          aria-label={t(key)}
          aria-pressed={!q && view.kind === kind}
          className={cn(
            'flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:px-2.5',
            !q && view.kind === kind && 'bg-primary/10 text-primary hover:text-primary',
          )}
          key={kind}
          onClick={() => setView({ kind })}
          title={t(key)}
          type="button"
        >
          <Icon aria-hidden className="size-4" />
          <span className="max-sm:hidden">{t(key)}</span>
        </button>
      ))}
    </div>
  )
  const trashToggle = (
    <button
      aria-pressed={view.kind === 'trash'}
      className={cn(
        'flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 text-[0.8125rem] font-medium transition-colors hover:bg-muted max-sm:size-9 max-sm:justify-center max-sm:px-0',
        view.kind === 'trash' && 'border-primary/40 bg-primary/10 text-primary',
      )}
      onClick={() => setView({ kind: view.kind === 'trash' ? 'notes' : 'trash' })}
      title={t('keep.nav.trash')}
      type="button"
    >
      <Trash2 aria-hidden className="size-4" />
      <span className="max-sm:hidden">{t('keep.nav.trash')}</span>
    </button>
  )
  const moreMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-pressed={view.kind === 'archive'}
          className={cn(
            'flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 text-[0.8125rem] font-medium transition-colors hover:bg-muted max-sm:size-9 max-sm:justify-center max-sm:px-0',
            view.kind === 'archive' && 'border-primary/40 bg-primary/10 text-primary',
          )}
          title={t('keep.more')}
          type="button"
        >
          <MoreHorizontal aria-hidden className="size-4" />
          <span className="max-sm:hidden">{t('keep.more')}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem className="min-h-10" onSelect={toggleLayout}>
          {listLayout ? <LayoutGrid aria-hidden className="size-4" /> : <Rows3 aria-hidden className="size-4" />}
          {t(listLayout ? 'keep.gridView' : 'keep.listView')}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={cn('min-h-10', view.kind === 'archive' && 'bg-primary/10 text-primary')}
          onSelect={() => setView({ kind: view.kind === 'archive' ? 'notes' : 'archive' })}
        >
          <Archive aria-hidden className="size-4" />
          {t('keep.nav.archive')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const filtersActive = view.kind === 'label'
  const startNote = () => {
    setQuery('')
    if (view.kind !== 'notes' && view.kind !== 'label' && view.kind !== 'reminders')
      setView({ kind: 'notes' })
    setNewAsk(true)
  }
  const showComposer = !q && (view.kind === 'notes' || view.kind === 'label' || view.kind === 'reminders')

  return (
    <>
      {/* Phones: no title; the same buttons sit in the toolbar row under the search. */}
      <PageHeader
        actions={
          <div className="grid auto-cols-fr grid-flow-col items-start gap-2">
            <Button
              className="h-11 rounded-xl px-4 shadow-sm"
              disabled={!canCreate}
              onClick={startNote}
              type="button"
            >
              <Plus aria-hidden className="size-4" />
              {t('keep.newNote')}
            </Button>
            <Button
              aria-pressed={view.kind === 'trash'}
              className={cn(
                'h-11 rounded-xl px-3',
                view.kind === 'trash' && 'border-primary/40 bg-primary/10 text-primary',
              )}
              onClick={() => setView({ kind: view.kind === 'trash' ? 'notes' : 'trash' })}
              type="button"
              variant="outline"
            >
              <Trash2 aria-hidden className="size-4" />
              {t('keep.nav.trash')}
            </Button>
          </div>
        }
        className="max-sm:hidden"
        subtitle={t('notes.subtitle')}
        title={t('nav.notes')}
      />
      <div className="flex flex-col gap-4" dir={dir}>
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        {/* Search and layout, or the selection bar */}
        {selecting ? (
          <div className="sticky top-2 z-20 flex items-center gap-1 rounded-lg border bg-card px-2 py-1.5 shadow-md">
            <button className={iconButton} onClick={() => setSelected(new Set())} title={t('keep.clearSelection')} type="button">
              <X aria-hidden className="size-5" />
            </button>
            <span className="flex-1 px-2 text-base font-medium">{t('keep.selected', { n: digits(String(selected.size)) })}</span>
            {view.kind === 'trash' ? (
              <>
                <button className={iconButton} onClick={() => (selectedNotes.forEach((n) => n.mine && change(n.id, { trashedAt: null }, true)), setSelected(new Set()))} title={t('keep.restore')} type="button">
                  <RotateCcw aria-hidden className="size-5" />
                </button>
                <button className={iconButton} onClick={() => removeForever(selectedNotes.filter((n) => n.mine).map((n) => n.id))} title={t('keep.deleteForever')} type="button">
                  <Trash2 aria-hidden className="size-5" />
                </button>
              </>
            ) : (
              <>
                {(() => {
                  const allPinned = selectedNotes.every((n) => n.pinned)
                  return (
                    <button className={iconButton} onClick={() => bulk({ archived: false, pinned: !allPinned })} title={t(allPinned ? 'keep.unpin' : 'keep.pin')} type="button">
                      {allPinned ? <PinOff aria-hidden className="size-5" /> : <Pin aria-hidden className="size-5" />}
                    </button>
                  )
                })()}
                <ColorMenu onColor={(color) => bulk({ color })} />
                {(() => {
                  const allArchived = selectedNotes.every((n) => n.archived)
                  return (
                    <button
                      className={iconButton}
                      onClick={() => {
                        bulk(allArchived ? { archived: false } : { archived: true, pinned: false })
                        setSelected(new Set())
                        toast(t(allArchived ? 'keep.unarchived' : 'keep.archived'))
                      }}
                      title={t(allArchived ? 'keep.unarchive' : 'keep.archive')}
                      type="button"
                    >
                      {allArchived ? <ArchiveRestore aria-hidden className="size-5" /> : <Archive aria-hidden className="size-5" />}
                    </button>
                  )
                })()}
                <button
                  className={iconButton}
                  onClick={() => {
                    const ids = selectedNotes.filter((n) => n.mine).map((n) => n.id)
                    ids.forEach((id) => change(id, { pinned: false, trashedAt: new Date().toISOString() }, true))
                    setSelected(new Set())
                    undoToast('keep.trashed', () => ids.forEach((id) => change(id, { trashedAt: null }, true)))
                  }}
                  title={t('keep.deleteNote')}
                  type="button"
                >
                  <Trash2 aria-hidden className="size-5" />
                </button>
              </>
            )}
          </div>
        ) : (
          <FilterBar
            {...filterFold.bar}
            active={Boolean(q) || view.kind !== 'notes'}
            count=""
            onClear={() => {
              setQuery('')
              setView({ kind: 'notes' })
            }}
            onSearch={setQuery}
            search={t('keep.search')}
            value={query}
          >
            {labelsMenu}
            {viewSwitch}
            {moreMenu}
          </FilterBar>
        )}
        {/* Phones: the views, filter button, trash and more sit in one row under the search. */}
        {!selecting && (
          <PhoneToolbar
            below={filterFold.below(labelsMenu, filtersActive, () => setView({ kind: 'notes' }))}
            className="max-sm:-mt-6"
            rowClassName="sm:hidden"
            search={{ label: t('keep.search'), onChange: setQuery, value: query }}
            start={
              <Button
                className="h-9 rounded-xl px-4 shadow-sm"
                disabled={!canCreate}
                onClick={startNote}
                type="button"
              >
                <Plus aria-hidden className="size-4" />
                {t('keep.newNote')}
              </Button>
            }
          >
            {filterFold.toggle(filtersActive)}
            {trashToggle}
            {moreMenu}
          </PhoneToolbar>
        )}

        {showComposer && (
          <Composer
            canCreate={canCreate}
            colleagues={people}
            defaults={view.kind === 'label' ? { labels: [view.id] } : {}}
            labels={labels}
            me={me}
            onCreateLabel={createLabel}
            onCreated={(n) => setNotes((list) => [n, ...list])}
            onImages={(files) => addImages(0, files)}
            onAsked={() => setNewAsk(false)}
            ask={newAsk}
          />
        )}

        {view.kind === 'trash' && !q && (
          <div className="flex flex-wrap items-center justify-center gap-4 text-sm italic">
            <span>{t('keep.trashNote', { n: digits(String(TRASH_DAYS)) })}</span>
            {visible.some((n) => n.mine) && (
              <button
                className="cursor-pointer rounded-md px-4 py-2 font-medium text-foreground underline not-italic hover:bg-muted"
                onClick={() => removeForever(visible.filter((n) => n.mine).map((n) => n.id))}
                type="button"
              >
                {t('keep.emptyTrash')}
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-6" ref={gridRef}>
          {sections.length === 0 ? (
            <div className="flex flex-col items-center gap-5 py-24 text-muted-foreground">
              <emptyState.icon aria-hidden className="size-28 opacity-20" strokeWidth={1.25} />
              <p className="text-lg">{emptyState.text}</p>
            </div>
          ) : (
            width > 0 &&
            sections.map((section) => (
              <section className="flex flex-col gap-2" key={section.key}>
                {section.title && (
                  <h2
                    className="mx-auto text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
                    style={{ width: layout.cols * layout.colWidth + (layout.cols - 1) * GAP }}
                  >
                    {section.title}
                  </h2>
                )}
                <div className="mx-auto flex items-start" style={{ gap: GAP }}>
                  {columnsOf(section.notes).map((col, i) => (
                    <div className="tb-stagger flex flex-col" key={i} style={{ gap: GAP, width: layout.colWidth }}>
                      {col.map((n) => (
                        <NoteCard
                          actions={actionsFor(n)}
                          colleagues={people}
                          dragging={dragId === n.id}
                          hidden={openId === n.id}
                          key={n.id}
                          labels={labels}
                          me={me}
                          note={n}
                          onDragEnd={() => setDragId(null)}
                          onDragStart={() => setDragId(n.id)}
                          onDrop={() => dropOn(n, section.notes)}
                          onLabelClick={(id) => setView({ id, kind: 'label' })}
                          onOpen={() => setOpenId(n.id)}
                          onSelect={() => toggleSelect(n.id)}
                          selected={selected.has(n.id)}
                          selecting={selecting}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>

      {open && (
        <Editor
          actions={actionsFor(open)}
          colleagues={people}
          labels={labels}
          me={me}
          note={open}
          onClose={() => {
            const id = open.id
            setOpenId(null)
            // A note emptied out (no text, items, images, drawing or reminder) is discarded, not kept as a blank card.
            if (open.canEdit && !open.trashedAt && !open.reminderAt && isEmpty(open)) {
              clearTimeout(timers.current.get(id))
              timers.current.delete(id)
              pending.current.delete(id)
              setNotes((list) => list.filter((n) => n.id !== id))
              void deleteNotes([id])
              return
            }
            if (open.items.some((i) => !i.text.trim())) change(id, { items: open.items.filter((i) => i.text.trim()) })
            void flush(id)
          }}
          onHideLink={(url) => void hideLink(open.id, url)}
          onPatch={(partial) => change(open.id, partial)}
          onSaveNow={(partial) => {
            change(open.id, partial)
            return flush(open.id)
          }}
          updatedLabel={t('keep.edited', { when: fmt.edited(open.updatedAt) })}
        />
      )}

      <EditLabelsDialog labels={labels} onClose={() => setEditLabels(false)} open={editLabels} setLabels={setLabels} setNotes={setNotes} />

      <Dialog onOpenChange={(o) => !o && setConfirm(null)} open={Boolean(confirm)}>
        <DialogContent className="sm:max-w-sm" dir={dir}>
          <DialogHeader>
            <DialogTitle>{confirm?.text}</DialogTitle>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <button className="cursor-pointer rounded-md px-4 py-2 text-sm font-medium hover:bg-muted" onClick={() => setConfirm(null)} type="button">
              {t('common.cancel')}
            </button>
            <button
              className="cursor-pointer rounded-md px-4 py-2 text-sm font-medium text-foreground underline"
              onClick={() => {
                confirm?.action()
                setConfirm(null)
              }}
              type="button"
            >
              {t('keep.delete')}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      </div>
    </>
  )
}

/** The open note, over the grid (Keep's modal editor). Saves as you type. */
const Editor: React.FC<{
  actions: CardActions
  colleagues: Colleague[]
  labels: NoteLabelDTO[]
  me: Colleague
  note: NoteDTO
  onClose: () => void
  onHideLink: (url: string) => void // eslint-disable-line no-unused-vars
  onPatch: (partial: Partial<NoteDTO>) => void // eslint-disable-line no-unused-vars
  /** Changes the note and saves it at once; false when saving failed. */
  onSaveNow: (partial: Partial<NoteDTO>) => Promise<boolean> // eslint-disable-line no-unused-vars
  updatedLabel: string
}> = ({ actions, colleagues, labels, me, note, onClose, onHideLink, onPatch, onSaveNow, updatedLabel }) => {
  const { dir, t } = useI18n()
  const snap: Snap = { content: note.content, isList: note.isList, items: note.items, title: note.title }
  const history = useHistory(snap, (s) => onPatch(s))
  const [drawing, setDrawing] = useState(false)
  const editable = note.canEdit && !note.trashedAt
  // Back closes the open note (saving it), not the page.
  useHistoryLayer('tbNote', true, onClose)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[data-state=open][role=dialog], [data-state=open][role=menu]')) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const openPad = editable ? () => setDrawing(true) : undefined

  const patch = (partial: Partial<NoteDTO>) => {
    if ('title' in partial || 'content' in partial || 'items' in partial || 'isList' in partial) history.record()
    onPatch(partial)
  }

  return (
    <div
      className={NOTE_BACKDROP}
      dir={dir}
      // An open picker or menu closes first; the note stays.
      onMouseDown={(e) =>
        e.target === e.currentTarget && !document.querySelector('[data-radix-popper-content-wrapper] :is([role=dialog], [role=menu])') && onClose()
      }
    >
      <div
        aria-modal
        className={cn('keep-note', NOTE_WINDOW)}
        role="dialog"
        style={noteStyle(note.color)}
      >
        <SheetHandle onDismiss={onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NoteBody labels={labels} me={me} note={note} onDraw={openPad} onHideLink={onHideLink} onPatch={patch} people={colleagues} />
          {note.trashedAt ? (
            <p className="px-4 pb-2 text-sm italic opacity-70">{t('keep.trashReadOnly')}</p>
          ) : !note.canEdit ? (
            <p className="px-4 pb-2 text-sm italic opacity-70">{t('keep.viewOnly')}</p>
          ) : null}
          <p className="px-4 pb-2 text-end text-xs opacity-70">{updatedLabel}</p>
        </div>
        <div className="px-2.5 py-1.5">
          <NoteToolbar
            canRedo={history.canRedo}
            canUndo={history.canUndo}
            colleagues={colleagues}
            isList={note.isList}
            labels={labels}
            mode="editor"
            note={{ ...note, hasDrawing: Boolean(note.drawing) }}
            onArchive={() => {
              actions.onArchive()
              onClose()
            }}
            onClose={onClose}
            onColor={actions.onColor}
            onCopy={actions.onCopy}
            onCreateLabel={actions.onCreateLabel}
            onDeleteForever={actions.onDeleteForever}
            onDraw={openPad}
            onImages={actions.onImages}
            onLabels={actions.onLabels}
            onRedo={history.redo}
            onReminder={actions.onReminder}
            onRestore={actions.onRestore}
            onShares={actions.onShares}
            onToggleList={() => patch(toggledList(note))}
            onTrash={actions.onTrash}
            onUndo={history.undo}
          />
        </div>
      </div>
      {drawing && (
        <HandwritingPad
          color={note.color}
          initial={note.drawing}
          onDone={(r) => {
            setDrawing(false)
            onPatch(r)
          }}
          onSave={onSaveNow}
          share={
            note.mine && (
              <ShareButton
                collection="notes"
                colleagues={colleagues}
                id={note.id}
                onSaved={actions.onShares}
                shares={note.shares}
                title={note.title || t('nav.notes')}
                trigger={(open) => (
                  <button
                    aria-label={t('share.action')}
                    className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-primary transition hover:bg-muted"
                    onClick={open}
                    title={t('share.action')}
                    type="button"
                  >
                    <Users aria-hidden className="size-[18px]" />
                  </button>
                )}
              />
            )
          }
          title={note.title}
        />
      )}
    </div>
  )
}

const blankDraft = (me: Colleague, isList: boolean, defaults: Partial<NoteDTO>): NoteDTO => ({
  archived: false,
  canEdit: true,
  color: 'default',
  content: '',
  createdAt: new Date().toISOString(),
  drawing: null,
  id: 0,
  images: [],
  isList,
  items: [],
  labels: [],
  links: [],
  mine: true,
  order: 0,
  owner: me.id,
  pinned: false,
  nextReminderAt: null,
  recurrence: null,
  reminderAt: null,
  shares: [],
  title: '',
  trashedAt: null,
  updatedAt: new Date().toISOString(),
  ...defaults,
})

/** "Take a note…": grows into a note on click and is saved when it closes. */
const Composer: React.FC<{
  /** The create button asked for a new text note. */
  ask: boolean
  canCreate: boolean
  colleagues: Colleague[]
  defaults: Partial<NoteDTO>
  labels: NoteLabelDTO[]
  me: Colleague
  onCreateLabel: (name: string) => Promise<NoteLabelDTO | null> // eslint-disable-line no-unused-vars
  onCreated: (n: NoteDTO) => void // eslint-disable-line no-unused-vars
  onAsked: () => void // eslint-disable-line no-unused-vars
  /** The "+" menu: starts a note of this type at once, in a window over any page. */
  quick?: { onDone: () => void; type: QuickNoteType }
  onImages: (files: File[]) => Promise<NoteImage[] | undefined> // eslint-disable-line no-unused-vars
}> = ({ ask, canCreate, colleagues, defaults, labels, me, onAsked, onCreateLabel, onCreated, onImages, quick }) => {
  const { dir, t } = useI18n()
  const [draft, setDraft] = useState<NoteDTO | null>(null)
  const [focus, setFocus] = useState<'body' | 'list' | 'title'>('title')
  /** The handwriting paper is open: over the composer, or before there is a draft. */
  const [drawing, setDrawing] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const saving = useRef(false)
  const history = useHistory(draft ? { content: draft.content, isList: draft.isList, items: draft.items, title: draft.title } : null, (s) =>
    setDraft((d) => (d ? { ...d, ...s } : d)),
  )

  const start = (isList: boolean, extra: Partial<NoteDTO> = {}) => {
    history.reset()
    setFocus('title')
    setDraft(blankDraft(me, isList, { ...defaults, ...extra }))
  }

  useEffect(() => {
    if (!ask) return
    onAsked()
    if (canCreate) start(false)
  }, [ask]) // eslint-disable-line react-hooks/exhaustive-deps

  const quickRef = useRef(quick)
  quickRef.current = quick
  const started = useRef(false)
  // `/notes?new=<type>` starts a note of that type at once.
  // `new=1` is kept for old links/bookmarks and means a plain text note.
  useEffect(() => {
    if (started.current) return
    const url = new URL(window.location.href)
    const type = quick?.type ?? url.searchParams.get('new')
    if (!canCreate || !type) return
    started.current = true
    if (!quick) {
      url.searchParams.delete('new')
      window.history.replaceState(window.history.state, '', url)
    }
    if (type === 'image') file.current?.click()
    else if (type === 'draw') setDrawing(true)
    else start(type === 'list')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving the picture chooser without one ends a quick note.
  useEffect(() => {
    const input = file.current
    const onCancel = () => quickRef.current?.onDone()
    input?.addEventListener('cancel', onCancel)
    return () => input?.removeEventListener('cancel', onCancel)
  }, [draft])

  const close = useCallback(
    async (extra: Partial<NoteDTO> = {}) => {
      const d = draftRef.current
      if (!d || saving.current) return
      const note = { ...d, ...extra, items: d.items.filter((i) => i.text.trim()) }
      setDraft(null)
      quickRef.current?.onDone()
      if (isEmpty(note)) return
      saving.current = true
      const res = await createNote({ ...toPatch(note), trashed: false })
      saving.current = false
      if (res.error || !res.data) return void toast.error(res.error ?? t('common.error'))
      onCreated(res.data)
      if (note.archived) toast(t('keep.archived'))
    },
    [onCreated, t],
  )

  useEffect(() => {
    if (!draft) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element
      if (box.current?.contains(target) || target.closest('[data-radix-popper-content-wrapper], [role=dialog], [role=menu], [data-sonner-toaster]')) return
      void close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[data-state=open][role=dialog], [data-state=open][role=menu]') && void close()
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [draft, close])

  const patch = (partial: Partial<NoteDTO>) => {
    if ('title' in partial || 'content' in partial || 'items' in partial || 'isList' in partial) history.record()
    setDraft((d) => (d ? { ...d, ...partial } : d))
  }
  // Back saves the note being written (as clicking outside it does), not leave the page.
  useHistoryLayer('tbDraft', Boolean(draft), () => void close())

  const pad = drawing && (
    <HandwritingPad
      color={draft?.color ?? 'default'}
      initial={draft?.drawing ?? null}
      title={draft?.title}
      onDone={(r) => {
        setDrawing(false)
        if (draftRef.current) patch(r)
        else if (r.drawing) start(false, r)
        else quick?.onDone()
      }}
    />
  )

  if (!canCreate)
    return (
      <div className="mx-auto w-full max-w-[600px] rounded-lg border px-4 py-3 text-sm text-muted-foreground shadow-sm">{t('plan.limitNote')}</div>
    )

  // No bar: the page's "New note" menu clicks these (the keyboard shortcuts do too).
  if (!draft)
    return (
      <>
        <div className="hidden">
          <button data-shortcut={quick ? undefined : 'new'} onClick={() => start(false)} tabIndex={-1} type="button" />
          <button data-shortcut="new-list" onClick={() => start(true)} tabIndex={-1} type="button" />
          <button data-shortcut="new-image" onClick={() => file.current?.click()} tabIndex={-1} type="button" />
          <button data-shortcut="new-draw" onClick={() => setDrawing(true)} tabIndex={-1} type="button" />
        </div>
        {pad}
        <input
          accept="image/*"
          className="hidden"
          multiple
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (!files.length) return
            start(false)
            const images = await onImages(files)
            if (images?.length) setDraft((d) => (d ? { ...d, images: [...d.images, ...images] } : d))
          }}
          ref={file}
          type="file"
        />
      </>
    )

  const form = (
    <div
      aria-label={quick ? t('quick.note') : undefined}
      aria-modal={quick ? true : undefined}
      className={cn(
        'keep-note mx-auto w-full max-w-[600px] rounded-lg border',
        quick
          ? NOTE_WINDOW
          : 'shadow-[0_1px_2px_0_rgba(60,64,67,.3),0_2px_6px_2px_rgba(60,64,67,.15)] dark:shadow-[0_1px_2px_0_rgba(0,0,0,.6),0_2px_6px_2px_rgba(0,0,0,.3)]',
      )}
      ref={box}
      role={quick ? 'dialog' : undefined}
      style={noteStyle(draft.color)}
    >
      {quick && <SheetHandle onDismiss={() => void close()} />}
      <div className={cn(quick && 'min-h-0 flex-1 overflow-y-auto')}>
        <NoteBody autoFocus={draft.drawing ? undefined : focus} labels={labels} me={me} note={draft} onDraw={() => setDrawing(true)} onPatch={patch} people={colleagues} />
      </div>
      <div className="px-2.5 py-1.5">
        <NoteToolbar
          canRedo={history.canRedo}
          canUndo={history.canUndo}
          colleagues={colleagues}
          isList={draft.isList}
          labels={labels}
          mode="composer"
          note={{ ...draft, hasDrawing: Boolean(draft.drawing) }}
          onArchive={() => void close({ archived: true, pinned: false })}
          onClose={() => void close()}
          onColor={(color) => patch({ color })}
          onCreateLabel={onCreateLabel}
          onDraw={() => setDrawing(true)}
          onImages={async (files) => {
            const images = await onImages(files)
            if (images?.length) setDraft((d) => (d ? { ...d, images: [...d.images, ...images] } : d))
          }}
          onLabels={(ids) => patch({ labels: ids })}
          onRedo={history.redo}
          onReminder={(reminderAt, recurrence) => patch(reminderPatch(reminderAt, recurrence))}
          onToggleList={() => patch(toggledList(draft))}
          onUndo={history.undo}
        />
      </div>
      {!quick && pad}
    </div>
  )
  if (!quick) return form
  return (
    <div className={NOTE_BACKDROP} dir={dir}>
      {form}
      {pad}
    </div>
  )
}

export type QuickNoteType = 'draw' | 'image' | 'list' | 'text'

/** A new note in a window over any page (the "+" menu), saved when it closes. */
export const QuickNote: React.FC<{
  canCreate: boolean
  colleagues: Colleague[]
  initialLabels: NoteLabelDTO[]
  me: Colleague
  onCreated: () => void
  onDone: () => void
  type: QuickNoteType
}> = ({ canCreate, colleagues, initialLabels, me, onCreated, onDone, type }) => {
  const { t } = useI18n()
  const [labels, setLabels] = useState(initialLabels)
  useEffect(() => {
    if (canCreate) return
    toast.error(t('plan.limitNote'))
    onDone()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!canCreate) return null
  return (
    <Composer
      ask={false}
      canCreate
      colleagues={colleagues}
      defaults={{}}
      labels={labels}
      me={me}
      onAsked={() => undefined}
      onCreated={(note) => {
        toast.success(t('note.created'))
        window.dispatchEvent(new CustomEvent(NOTE_CREATED_EVENT, { detail: note }))
        onCreated()
      }}
      onCreateLabel={async (name) => {
        const res = await createNoteLabel(name)
        if (res.error || !res.data) {
          toast.error(res.error ?? t('common.error'))
          return null
        }
        setLabels((list) => [...list, res.data!].sort((a, b) => a.name.localeCompare(b.name)))
        return res.data
      }}
      onImages={(files) => uploadImages(files, t)}
      quick={{ onDone, type }}
    />
  )
}

/** Keep's "Edit labels": create, rename and delete labels. */
const EditLabelsDialog: React.FC<{
  labels: NoteLabelDTO[]
  onClose: () => void
  open: boolean
  setLabels: React.Dispatch<React.SetStateAction<NoteLabelDTO[]>>
  setNotes: React.Dispatch<React.SetStateAction<NoteDTO[]>>
}> = ({ labels, onClose, open, setLabels, setNotes }) => {
  const { dir, t } = useI18n()
  const [name, setName] = useState('')
  const create = async () => {
    const clean = name.trim()
    if (!clean) return
    const res = await createNoteLabel(clean)
    if (res.error || !res.data) return void toast.error(res.error ?? t('common.error'))
    setLabels((list) => [...list, res.data!].sort((a, b) => a.name.localeCompare(b.name)))
    setName('')
  }
  const rename = async (id: number, value: string) => {
    const before = labels.find((l) => l.id === id)
    if (!before || !value.trim() || value.trim() === before.name) return
    const res = await renameNoteLabel(id, value)
    if (res.error || !res.data) return void toast.error(res.error ?? t('common.error'))
    setLabels((list) => list.map((l) => (l.id === id ? res.data! : l)))
  }
  const remove = async (id: number) => {
    const res = await deleteNoteLabel(id)
    if (res.error) return void toast.error(res.error)
    setLabels((list) => list.filter((l) => l.id !== id))
    setNotes((list) => list.map((n) => (n.labels.includes(id) ? { ...n, labels: n.labels.filter((l) => l !== id) } : n)))
  }
  return (
    <Dialog onOpenChange={(o) => !o && onClose()} open={open}>
      <DialogContent className="gap-2 p-4 sm:max-w-xs" dir={dir}>
        <DialogHeader>
          <DialogTitle className="text-base">{t('keep.editLabels')}</DialogTitle>
          <DialogDescription className="sr-only">{t('keep.editLabels')}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 border-b py-1">
          <Plus aria-hidden className="size-5 opacity-70" />
          <input
            autoFocus
            className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none"
            maxLength={50}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void create()}
            placeholder={t('keep.createNewLabel')}
            value={name}
          />
          <button className={iconButton} disabled={!name.trim()} onClick={() => void create()} title={t('keep.createLabelShort')} type="button">
            <Check aria-hidden className="size-4" />
          </button>
        </div>
        <ul className="flex max-h-80 flex-col overflow-y-auto">
          {labels.map((l) => (
            <LabelRow key={l.id} label={l} onDelete={() => void remove(l.id)} onRename={(v) => void rename(l.id, v)} />
          ))}
        </ul>
        <div className="flex justify-end border-t pt-2">
          <button className="cursor-pointer rounded-md px-5 py-2 text-sm font-medium hover:bg-muted" onClick={onClose} type="button">
            {t('keep.done')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const LabelRow: React.FC<{ label: NoteLabelDTO; onDelete: () => void; onRename: (v: string) => void }> = ({ label, onDelete, onRename }) => { // eslint-disable-line no-unused-vars
  const { t } = useI18n()
  const [value, setValue] = useState(label.name)
  useEffect(() => setValue(label.name), [label.name])
  return (
    <li className="group/row flex items-center gap-2 py-0.5">
      <button className={cn(iconButton, 'size-8')} onClick={onDelete} title={t('keep.deleteLabel')} type="button">
        <Tag aria-hidden className="size-4 group-hover/row:hidden" />
        <Trash2 aria-hidden className="hidden size-4 group-hover/row:block" />
      </button>
      <input
        className="min-w-0 flex-1 border-b border-transparent bg-transparent py-1 text-sm outline-none focus:border-border"
        dir="auto"
        maxLength={50}
        onBlur={() => onRename(value)}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        value={value}
      />
      <Pencil aria-hidden className="size-4 opacity-50" />
    </li>
  )
}

