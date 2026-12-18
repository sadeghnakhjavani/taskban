'use client'

import {
  CornerUpLeft,
  Link2,
  Loader2,
  MessagesSquare,
  MoreHorizontal,
  Paperclip,
  Pencil,
  SendHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  addComment,
  type CommentRow,
  deleteComment,
  listComments,
  updateComment,
} from '@/app/(app)/commentActions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LinkPreviews } from '@/components/links/LinkPreviews'
import { Avatar } from '@/components/shell/Avatar'
import { timeAgo } from '@/lib/i18n/relative'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { textDir } from '@/utilities/textDir'

import type { BoardMember } from '../CardDialog'
import { FileBadge } from '../fileKind'
import { type Attachment, uploadMedia } from '../mediaUpload'
import { EmojiButton } from './emoji'
import { FILE_LINK_RE, MentionText } from './MentionText'
import { threadComments } from './thread'

/** What is being typed in the comment box (kept in the card's draft too). */
export type CommentDraft = {
  body: string
  files: Attachment[]
  mentions: number[]
  parentId: null | number
}
export const EMPTY_COMMENT: CommentDraft = { body: '', files: [], mentions: [], parentId: null }
export const commentDraftEmpty = (d: CommentDraft) => !d.body.trim() && !d.files.length

/** Marks the composer: the card's own drop/paste handlers leave files dropped here to it. */
export const COMPOSER_ATTR = 'data-comment-composer'

const FileTiles: React.FC<{
  files: Attachment[]
  onRemove?: (id: number) => void // eslint-disable-line no-unused-vars
  small?: boolean
}> = ({ files, onRemove, small }) => {
  const { t } = useI18n()
  return (
    <ul
      className={cn(
        'grid gap-1.5',
        small
          ? 'grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))]'
          : 'grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]',
      )}
    >
      {files.map((f) => (
        <li key={f.id} className="group relative overflow-hidden rounded-lg bg-background/70">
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
                <img alt={f.name} className="absolute inset-0 size-full object-cover" src={f.url} />
              ) : (
                <FileBadge file={f.file} mimeType={f.mimeType} />
              )}
            </div>
            <p className="truncate px-1.5 py-1 text-[0.7rem] font-medium" dir="auto">
              {f.name}
            </p>
          </a>
          {onRemove && (
            <button
              aria-label={t('card.attach.remove')}
              className="absolute end-1 top-1 grid size-6 cursor-pointer place-items-center rounded-full bg-background/90 text-muted-foreground shadow hover:text-foreground"
              onClick={() => onRemove(f.id)}
              type="button"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The `@query` being typed right before the caret, if any (start of text or after a space). */
const mentionQuery = (text: string, caret: number) => {
  const before = text.slice(0, caret)
  const match = /(^|\s)@([^\s@]{0,30})$/.exec(before)
  return match ? { query: match[2]!, start: caret - match[2]!.length - 1 } : null
}

/**
 * A card's comments, under its attachments in a box of their own. Oldest first, each reply
 * indented under the comment it answers and quoting it (click the quote to jump to it). Typing `@` lists
 * the project's people to mention; Enter sends, Shift+Enter starts a new line. Files are added with
 * the paperclip, by dropping them on the box or by pasting.
 */
export const TaskComments: React.FC<{
  canComment: boolean
  draft: CommentDraft
  isAdmin: boolean
  meId: number
  members: BoardMember[]
  onDraftChange: (draft: CommentDraft) => void // eslint-disable-line no-unused-vars
  taskId: number
}> = ({ canComment, draft, isAdmin, meId, members, onDraftChange, taskId }) => {
  const { dir, locale, t } = useI18n()
  const [comments, setComments] = useState<CommentRow[] | null>(null)
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(0)
  const [dropping, setDropping] = useState(false)
  const [mention, setMention] = useState<null | { index: number; query: string; start: number }>(
    null,
  )
  const [flash, setFlash] = useState<null | number>(null)
  const [showList, setShowList] = useState(false)
  const [editing, setEditing] = useState<null | { body: string; files: Attachment[]; id: number; mentions: number[] }>(null)
  const editFileInput = useRef<HTMLInputElement>(null)
  const [editUploading, setEditUploading] = useState(0)
  const [editMention, setEditMention] = useState<null | {
    index: number
    query: string
    start: number
  }>(null)
  const editArea = useRef<HTMLTextAreaElement>(null)
  const [deleting, setDeleting] = useState<CommentRow | null>(null)
  const [removing, setRemoving] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  // The latest draft, for uploads that finish after more typing.
  const latest = useRef(draft)
  latest.current = draft
  const update = (patch: Partial<CommentDraft>) => onDraftChange({ ...latest.current, ...patch })

  useEffect(() => {
    let live = true
    listComments(taskId)
      .then((rows) => live && setComments(rows ?? []))
      .catch(() => live && setComments([]))
    return () => {
      live = false
    }
  }, [taskId])

  // Opened from /task/<id>#comment-<n>: bring that comment to the top of the view once, with a flash.
  const anchored = useRef(false)
  useEffect(() => {
    if (!comments || anchored.current) return
    const match = /^#comment-(\d+)$/.exec(window.location.hash)
    if (!match) return
    anchored.current = true
    const wanted = Number(match[1])
    if (!comments.some((c) => c.id === wanted)) return
    requestAnimationFrame(() => {
      document
        .getElementById(`comment-${wanted}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      setFlash(wanted)
      window.setTimeout(() => setFlash((f) => (f === wanted ? null : f)), 2200)
    })
  }, [comments])

  const copyLink = (commentId: number) => {
    const url = `${window.location.origin}/task/${taskId}#comment-${commentId}`
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success(t('comments.linkCopied')))
      .catch(() => toast.error(t('common.error')))
  }

  const byId = useMemo(() => new Map((comments ?? []).map((c) => [c.id, c])), [comments])
  const person = (id: null | number) => members.find((m) => m.id === id)
  const nameOf = (id: null | number) => person(id)?.display ?? t('comments.formerMember')
  const replyTo = draft.parentId !== null ? byId.get(draft.parentId) : undefined

  const candidatesFor = (m: null | { query: string }) => {
    if (!m) return []
    const q = m.query.toLocaleLowerCase()
    return members
      .filter((x) => x.id !== meId)
      .filter(
        (x) =>
          !q ||
          x.display.toLocaleLowerCase().includes(q) ||
          (x.name ?? '').toLocaleLowerCase().includes(q),
      )
      .slice(0, 8)
  }
  const candidates = useMemo(
    () => candidatesFor(mention),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mention, members, meId],
  )
  const editCandidates = candidatesFor(editMention)

  const syncEditMention = (text: string, caret: number) => {
    const found = mentionQuery(text, caret)
    setEditMention(found ? { index: 0, ...found } : null)
  }

  const pickEditMention = (m: BoardMember) => {
    if (!editing || !editMention) return
    const el = editArea.current
    const caret = el?.selectionStart ?? editing.body.length
    const insert = `@${m.display} `
    const body = editing.body.slice(0, editMention.start) + insert + editing.body.slice(caret)
    setEditing({
      ...editing,
      body,
      mentions: editing.mentions.includes(m.id) ? editing.mentions : [...editing.mentions, m.id],
    })
    const at = editMention.start + insert.length
    setEditMention(null)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at, at)
    })
  }

  const syncMention = (text: string, caret: number) => {
    const found = mentionQuery(text, caret)
    setMention(found ? { index: 0, ...found } : null)
  }

  const pickMention = (m: BoardMember) => {
    if (!mention) return
    const el = textarea.current
    const caret = el?.selectionStart ?? draft.body.length
    const insert = `@${m.display} `
    const body = draft.body.slice(0, mention.start) + insert + draft.body.slice(caret)
    update({
      body,
      mentions: draft.mentions.includes(m.id) ? draft.mentions : [...draft.mentions, m.id],
    })
    setMention(null)
    requestAnimationFrame(() => {
      el?.focus()
      const at = mention.start + insert.length
      el?.setSelectionRange(at, at)
    })
  }

  const insertText = (text: string) => {
    const el = textarea.current
    const start = el?.selectionStart ?? draft.body.length
    const end = el?.selectionEnd ?? start
    update({ body: draft.body.slice(0, start) + text + draft.body.slice(end) })
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + text.length, start + text.length)
    })
  }

  const upload = async (picked: File[]) => {
    if (!canComment) return
    for (const file of picked) {
      setUploading((n) => n + 1)
      try {
        const { attachment } = await uploadMedia(file, t('card.attach.pasted'), (name) =>
          t('card.attach.failed', { name }),
        )
        update({ files: [...latest.current.files, attachment] })
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('common.error'))
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  const editInsert = (text: string) => {
    const el = editArea.current
    setEditing((e) => {
      if (!e) return e
      const start = el?.selectionStart ?? e.body.length
      const end = el?.selectionEnd ?? start
      requestAnimationFrame(() => {
        el?.focus()
        el?.setSelectionRange(start + text.length, start + text.length)
      })
      return { ...e, body: e.body.slice(0, start) + text + e.body.slice(end) }
    })
  }

  const editUpload = async (picked: File[]) => {
    for (const file of picked) {
      setEditUploading((n) => n + 1)
      try {
        const { attachment } = await uploadMedia(file, t('card.attach.pasted'), (name) =>
          t('card.attach.failed', { name }),
        )
        setEditing((e) => (e ? { ...e, files: [...e.files, attachment] } : e))
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t('common.error'))
      } finally {
        setEditUploading((n) => n - 1)
      }
    }
  }

  const send = async () => {
    const body = draft.body.trim()
    if (sending || uploading || (!body && !draft.files.length)) return
    setSending(true)
    // Only people whose `@Name` is still in the text count as mentioned.
    const mentions = draft.mentions.filter((id) => {
      const m = person(id)
      return m && body.includes(`@${m.display}`)
    })
    const result = await addComment({
      attachmentNames: Object.fromEntries(draft.files.map((f) => [String(f.id), f.name])),
      attachments: draft.files.map((f) => f.id),
      body,
      mentions,
      parentId: draft.parentId,
      taskId,
    })
    setSending(false)
    if (result.error || !result.comment) {
      toast.error(result.error ?? t('comments.failed'))
      return
    }
    setComments((all) => [...(all ?? []), result.comment!])
    onDraftChange(EMPTY_COMMENT)
    setMention(null)
    const id = result.comment.id
    requestAnimationFrame(() =>
      document
        .getElementById(`comment-${id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
    )
  }

  const remove = async (c: CommentRow) => {
    setRemoving(true)
    const result = await deleteComment(c.id)
    setRemoving(false)
    setDeleting(null)
    if (result.error) {
      toast.error(result.error)
      return
    }
    setComments((all) => (all ?? []).filter((x) => x.id !== c.id))
    if (draft.parentId === c.id) update({ parentId: null })
  }

  const saveEdit = async () => {
    if (!editing || editUploading) return
    const body = editing.body.trim()
    const original = (comments ?? []).find((x) => x.id === editing.id)
    if (!original) return setEditing(null)
    if (!body && !editing.files.length) return
    const mentions = [...new Set([...original.mentions, ...editing.mentions])].filter((id) => {
      const m = person(id)
      return m && body.includes(`@${m.display}`)
    })
    const result = await updateComment(editing.id, {
      attachmentNames: Object.fromEntries(editing.files.map((f) => [String(f.id), f.name])),
      attachments: editing.files.map((f) => f.id),
      body,
      mentions,
    })
    if (result.error || !result.comment) {
      toast.error(result.error ?? t('comments.failed'))
      return
    }
    setComments((all) => (all ?? []).map((x) => (x.id === editing.id ? result.comment! : x)))
    setEditing(null)
    setEditMention(null)
  }

  const jumpTo = (id: number) => {
    document
      .getElementById(`comment-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setFlash(id)
    window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400)
  }

  const reply = (c: CommentRow) => {
    update({ parentId: c.id })
    requestAnimationFrame(() => textarea.current?.focus())
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Persian/IME input composes characters with Enter: never send mid-composition.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (mention && candidates.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : -1
        setMention({
          ...mention,
          index: (mention.index + step + candidates.length) % candidates.length,
        })
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        pickMention(candidates[mention.index] ?? candidates[0]!)
        return
      }
    }
    if (e.key === 'Escape') {
      // Close the mention list or the reply first; never the whole card from here.
      if (mention || draft.parentId !== null) {
        e.preventDefault()
        e.stopPropagation()
        if (mention) setMention(null)
        else update({ parentId: null })
      }
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send()
    }
  }

  return (
    <section
      aria-label={t('comments.title')}
      className="flex flex-col gap-3 max-lg:rounded-2xl max-lg:border max-lg:bg-muted/20 max-lg:p-3.5"
    >
      <h3 className="order-1 flex items-center gap-2 px-1 text-xs font-semibold text-muted-foreground">
        <MessagesSquare aria-hidden className="size-4" />
        <span className="flex-1">{t('comments.title')}</span>
        {comments && comments.length > 0 && (
          <span className="tabular-nums">{comments.length.toLocaleString(locale)}</span>
        )}
      </h3>

      {/* Phones: the thread folds away behind a button; only the new-comment box stays. */}
      <button
        aria-expanded={showList}
        className="order-3 flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-card text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted lg:hidden"
        onClick={() => setShowList((v) => !v)}
        type="button"
      >
        <MessagesSquare aria-hidden className="size-4" />
        {t(showList ? 'comments.hideList' : 'comments.showList')}
        {comments && comments.length > 0 && (
          <span className="tabular-nums">({comments.length.toLocaleString(locale)})</span>
        )}
      </button>
      <div className={cn('order-4 flex-col gap-3', showList ? 'flex' : 'hidden lg:flex')}>
        {comments === null ? (
          <p className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            {t('comments.loading')}
          </p>
        ) : comments.length === 0 ? (
          <p className="px-1 py-2 text-xs text-muted-foreground">{t('comments.none')}</p>
        ) : (
          <ol className="flex flex-col gap-2.5">
            {threadComments(comments).map(({ comment: c, depth }) => {
              const author = person(c.authorId)
              const parent = c.parentId !== null ? byId.get(c.parentId) : undefined
              const mine = c.authorId === meId
              return (
                <li
                  key={c.id}
                  className={cn(
                    'group flex gap-2.5 px-1 py-1 transition-colors',
                    depth ? 'rounded-e-2xl' : 'rounded-2xl',
                    depth > 0 && 'border-s-2 border-primary/25 ps-2.5',
                    flash === c.id && 'bg-primary/10',
                  )}
                  id={`comment-${c.id}`}
                  // A reply sits under what it answers, one step further in.
                  style={depth ? { marginInlineStart: `${depth * 1.5}rem` } : undefined}
                >
                  <Avatar
                    className="mt-0.5 size-8"
                    id={c.authorId ?? 0}
                    name={author?.name ?? null}
                    src={author?.avatarUrl}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div
                      className={cn(
                        'flex flex-col gap-1.5 rounded-2xl rounded-ss-md px-3 py-2 shadow-xs',
                        mine ? 'bg-primary/10' : 'bg-background',
                      )}
                    >
                      <span className="flex items-baseline gap-2">
                        <span className="truncate text-xs font-medium" dir="auto">
                          {nameOf(c.authorId)}
                        </span>
                        <time
                          className="shrink-0 text-[0.65rem] text-muted-foreground"
                          dateTime={c.createdAt}
                          title={new Date(c.createdAt).toLocaleString(
                            locale === 'fa' ? 'fa-IR' : 'en-US',
                          )}
                        >
                          {timeAgo(c.createdAt, locale)}
                        </time>
                      </span>
                      {c.parentId !== null && (
                        <button
                          className="flex min-w-0 cursor-pointer flex-col items-start rounded-lg border-s-2 border-primary bg-primary/5 px-2 py-1 text-start text-xs disabled:cursor-default"
                          disabled={!parent}
                          onClick={() => parent && jumpTo(parent.id)}
                          type="button"
                        >
                          <span className="font-semibold text-primary" dir="auto">
                            {parent ? nameOf(parent.authorId) : t('comments.deleted')}
                          </span>
                          {parent && (
                            <span className="line-clamp-1 w-full text-muted-foreground" dir="auto">
                              {parent.body ? (
                                <MentionText
                                  members={members}
                                  mentions={parent.mentions}
                                  text={parent.body}
                                />
                              ) : (
                                t('comments.fileOnly')
                              )}
                            </span>
                          )}
                        </button>
                      )}
                      {editing?.id === c.id ? (
                        // Escape here ends the edit, never the whole card (as in the new-comment box).
                        <div
                          className="flex flex-col gap-1.5"
                          {...{ [COMPOSER_ATTR]: '' }}
                          data-busy=""
                        >
                          <div className="relative">
                          {editMention && editCandidates.length > 0 && (
                            <ul
                              className="absolute inset-x-0 top-full z-30 mt-1 flex max-h-56 flex-col overflow-y-auto rounded-2xl border bg-popover p-1 shadow-xl"
                              dir={dir}
                              role="listbox"
                            >
                              {editCandidates.map((m, i) => (
                                <li key={m.id}>
                                  <button
                                    aria-selected={i === editMention.index}
                                    className={cn(
                                      'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-start text-sm',
                                      i === editMention.index ? 'bg-primary/10' : 'hover:bg-muted',
                                    )}
                                    onMouseDown={(e) => {
                                      e.preventDefault()
                                      pickEditMention(m)
                                    }}
                                    onMouseEnter={() => setEditMention({ ...editMention, index: i })}
                                    role="option"
                                    type="button"
                                  >
                                    <Avatar className="size-7" id={m.id} name={m.name} src={m.avatarUrl} />
                                    <span className="truncate font-medium" dir="auto">
                                      {m.display}
                                    </span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                          <textarea
                            ref={editArea}
                            autoFocus
                            className="field-sizing-content max-h-48 min-h-9 w-full resize-none rounded-lg border bg-background px-2 py-1.5 text-start text-sm leading-6 outline-none focus:border-primary"
                            dir={textDir(editing.body) ?? dir}
                            maxLength={5000}
                            onBlur={() => setEditMention(null)}
                            onChange={(e) => {
                              setEditing({ ...editing, body: e.target.value })
                              syncEditMention(e.target.value, e.target.selectionStart)
                            }}
                            onClick={(e) =>
                              syncEditMention(e.currentTarget.value, e.currentTarget.selectionStart)
                            }
                            onKeyDown={(e) => {
                              if (e.nativeEvent.isComposing || e.keyCode === 229) return
                              if (editMention && editCandidates.length) {
                                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                                  e.preventDefault()
                                  const step = e.key === 'ArrowDown' ? 1 : -1
                                  setEditMention({
                                    ...editMention,
                                    index:
                                      (editMention.index + step + editCandidates.length) %
                                      editCandidates.length,
                                  })
                                  return
                                }
                                if (e.key === 'Enter' || e.key === 'Tab') {
                                  e.preventDefault()
                                  pickEditMention(editCandidates[editMention.index] ?? editCandidates[0]!)
                                  return
                                }
                              }
                              if (e.key === 'Escape') {
                                e.stopPropagation()
                                if (editMention) setEditMention(null)
                                else setEditing(null)
                              }
                              else if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault()
                                void saveEdit()
                              }
                            }}
                            value={editing.body}
                          />
                          </div>
                          {(editing.files.length > 0 || editUploading > 0) && (
                            <div className="flex flex-col gap-1.5">
                              <FileTiles
                                files={editing.files}
                                onRemove={(id) =>
                                  setEditing((e) =>
                                    e ? { ...e, files: e.files.filter((f) => f.id !== id) } : e,
                                  )
                                }
                                small
                              />
                              {editUploading > 0 && (
                                <span className="flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
                                  <Loader2 aria-hidden className="size-3.5 animate-spin" />
                                  {t('card.attach.uploading')}
                                </span>
                              )}
                            </div>
                          )}
                          <input
                            ref={editFileInput}
                            className="hidden"
                            multiple
                            onChange={(e) => {
                              void editUpload([...(e.target.files ?? [])])
                              e.target.value = ''
                            }}
                            type="file"
                          />
                          <span className="flex items-center gap-1.5">
                            <button
                              className="cursor-pointer rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                              onClick={() => void saveEdit()}
                              type="button"
                            >
                              {t('comments.saveEdit')}
                            </button>
                            <button
                              className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted"
                              onClick={() => setEditing(null)}
                              type="button"
                            >
                              {t('comments.cancelEdit')}
                            </button>
                            <span className="ms-auto flex items-center gap-0.5">
                              <EmojiButton onPick={editInsert} />
                              <button
                                aria-label={t('comments.attach')}
                                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                                onClick={() => editFileInput.current?.click()}
                                title={t('comments.attach')}
                                type="button"
                              >
                                <Paperclip aria-hidden className="size-5" />
                              </button>
                            </span>
                          </span>
                        </div>
                      ) : (
                        c.body && (
                          <p
                            className="text-sm leading-7 break-words whitespace-pre-wrap [overflow-wrap:anywhere]"
                            dir="auto"
                          >
                            <MentionText
                              links
                              members={members}
                              mentions={c.mentions}
                              text={c.body}
                            />
                          </p>
                        )
                      )}
                      {c.body && <LinkPreviews text={c.body.replace(FILE_LINK_RE, '$1')} />}
                      {c.files.length > 0 && <FileTiles files={c.files} />}
                    </div>
                    <span className="flex gap-1 ps-1 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      {canComment && (
                        <button
                          className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.7rem] font-semibold text-muted-foreground hover:bg-background hover:text-primary"
                          onClick={() => reply(c)}
                          type="button"
                        >
                          <CornerUpLeft aria-hidden className="size-3.5 rtl:-scale-x-100" />
                          {t('comments.reply')}
                        </button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            aria-label={t('comments.more')}
                            className="grid size-6 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-primary"
                            type="button"
                          >
                            <MoreHorizontal aria-hidden className="size-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          // The edit box takes the focus, not the menu's button.
                          onCloseAutoFocus={(e) => e.preventDefault()}
                        >
                          {mine && editing?.id !== c.id && (
                            <DropdownMenuItem onSelect={() => setEditing({ body: c.body, files: c.files, id: c.id, mentions: [] })}>
                              <Pencil aria-hidden className="size-4" />
                              {t('comments.edit')}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => copyLink(c.id)}>
                            <Link2 aria-hidden className="size-4" />
                            {t('comments.copyLink')}
                          </DropdownMenuItem>
                          {(mine || isAdmin) && (
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(c)}>
                              <Trash2 aria-hidden className="size-4" />
                              {t('comments.delete')}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>
      {canComment && (
        <div
          className={cn(
            'relative order-2 flex flex-col gap-2 rounded-2xl border bg-background p-2 transition-colors',
            dropping && 'border-dashed border-primary bg-primary/5',
          )}
          {...{ [COMPOSER_ATTR]: '' }}
          // While a mention list or a reply is open, Escape closes that rather than the card.
          data-busy={mention || draft.parentId !== null ? '' : undefined}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false)
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return
            e.preventDefault()
            setDropping(true)
          }}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return
            e.preventDefault()
            setDropping(false)
            void upload([...e.dataTransfer.files])
          }}
          onPaste={(e) => {
            const pasted = [...e.clipboardData.files]
            if (!pasted.length || e.clipboardData.types.includes('text/plain')) return
            e.preventDefault()
            void upload(pasted)
          }}
        >
          {replyTo && (
            <div className="flex items-center gap-2 rounded-xl bg-primary/5 px-2 py-1.5">
              <CornerUpLeft aria-hidden className="size-4 shrink-0 text-primary rtl:-scale-x-100" />
              <div className="flex min-w-0 flex-1 flex-col border-s-2 border-primary ps-2 text-xs">
                <span className="font-semibold text-primary" dir="auto">
                  {t('comments.replyingTo', { name: nameOf(replyTo.authorId) })}
                </span>
                <span className="line-clamp-1 text-muted-foreground" dir="auto">
                  {replyTo.body ? (
                    <MentionText
                      members={members}
                      mentions={replyTo.mentions}
                      text={replyTo.body}
                    />
                  ) : (
                    t('comments.fileOnly')
                  )}
                </span>
              </div>
              <button
                aria-label={t('comments.cancelReply')}
                className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
                onClick={() => update({ parentId: null })}
                type="button"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
          )}

          {(draft.files.length > 0 || uploading > 0) && (
            <div className="flex flex-col gap-1.5 px-1">
              <FileTiles
                files={draft.files}
                onRemove={(id) =>
                  update({ files: latest.current.files.filter((f) => f.id !== id) })
                }
                small
              />
              {uploading > 0 && (
                <span className="flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
                  <Loader2 aria-hidden className="size-3.5 animate-spin" />
                  {t('card.attach.uploading')}
                </span>
              )}
            </div>
          )}

          {mention && candidates.length > 0 && (
            <ul
              className="absolute inset-x-2 bottom-full z-30 mb-1 flex max-h-64 flex-col overflow-y-auto rounded-2xl border bg-popover p-1 shadow-xl"
              dir={dir}
              role="listbox"
            >
              {candidates.map((m, i) => (
                <li key={m.id}>
                  <button
                    aria-selected={i === mention.index}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-start text-sm',
                      i === mention.index ? 'bg-primary/10' : 'hover:bg-muted',
                    )}
                    onMouseDown={(e) => {
                      // Keep the caret in the text box.
                      e.preventDefault()
                      pickMention(m)
                    }}
                    onMouseEnter={() => setMention({ ...mention, index: i })}
                    role="option"
                    type="button"
                  >
                    <Avatar className="size-7" id={m.id} name={m.name} src={m.avatarUrl} />
                    <span className="truncate font-medium" dir="auto">
                      {m.display}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-end gap-1">
            <button
              aria-label={t('comments.send')}
              className="grid size-8 shrink-0 sm:size-9 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground transition-opacity disabled:cursor-default disabled:opacity-30"
              disabled={sending || uploading > 0 || commentDraftEmpty(draft)}
              onClick={() => void send()}
              title={t('comments.send')}
              type="button"
            >
              {sending ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <SendHorizontal aria-hidden className="size-4 rotate-[130deg] rtl:-scale-x-100" />
              )}
            </button>
            <button
              aria-hidden={draft.body.length > 0}
              aria-label={t('comments.attach')}
              className={cn(
                'grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-all duration-200 hover:bg-muted hover:text-primary',
                draft.body.length > 0 && 'pointer-events-none -mx-1 w-0 scale-75 opacity-0',
              )}
              onClick={() => fileInput.current?.click()}
              tabIndex={draft.body.length > 0 ? -1 : 0}
              title={t('comments.attach')}
              type="button"
            >
              <Paperclip aria-hidden className="size-5" />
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
            <textarea
              ref={textarea}
              aria-label={t('comments.placeholder')}
              data-shortcut="comment"
              className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-transparent px-1 py-1.5 text-start text-sm leading-6 outline-none placeholder:text-muted-foreground/60"
              // Follows the typed text; while empty, the placeholder follows the panel's language.
              dir={textDir(draft.body) ?? dir}
              maxLength={5000}
              onBlur={() => setMention(null)}
              onChange={(e) => {
                update({ body: e.target.value })
                syncMention(e.target.value, e.target.selectionStart)
              }}
              onClick={(e) => syncMention(e.currentTarget.value, e.currentTarget.selectionStart)}
              onKeyDown={onKeyDown}
              placeholder={t('comments.placeholder')}
              rows={1}
              value={draft.body}
            />
            <EmojiButton onPick={insertText} />
          </div>
        </div>
      )}
      <Dialog onOpenChange={(open) => !open && !removing && setDeleting(null)} open={!!deleting}>
        <DialogContent className="rounded-3xl sm:max-w-sm" dir={dir}>
          <DialogTitle className="text-start">{t('comments.deleteTitle')}</DialogTitle>
          <DialogDescription className="text-start">{t('comments.deleteConfirm')}</DialogDescription>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              disabled={removing}
              onClick={() => deleting && void remove(deleting)}
              variant="destructive"
            >
              {t('comments.delete')}
            </Button>
            <Button disabled={removing} onClick={() => setDeleting(null)} variant="outline">
              {t('common.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
