import type { Payload } from 'payload'

import { NOTE_TRASH_DAYS } from '@/collections/taskban/Notes'
import { relId } from '@/access/taskban/roles'
import type { Media, Note, User } from '@/payload-types'

import { parseDrawing } from './drawing'
import { extractUrls, fetchLinkPreview } from './linkPreview'
import type { NoteDTO, NoteLink } from './noteTypes'
import { nextOccurrence, parseRecurrence } from './recurrence'

const DAY = 24 * 60 * 60 * 1000

/** A note as the notes page sees it (needs `depth: 1` for image urls). */
/** A repeating reminder past its time points at its next occurrence. */
const nextReminder = (at: null | string | undefined, value: unknown) => {
  const recurrence = parseRecurrence(value)
  if (!at || !recurrence || Date.parse(at) >= Date.now()) return { nextReminderAt: at ?? null, recurrence: at ? recurrence : null }
  return { nextReminderAt: nextOccurrence(recurrence, at, Date.now())?.toISOString() ?? null, recurrence }
}

export const toNoteDTO = (note: Note, user: User): NoteDTO => {
  const owner = Number(relId(note.owner))
  const mine = owner === user.id
  const shares = (note.shares ?? []).map((s) => ({
    permission: (s.permission === 'edit' ? 'edit' : 'view') as 'edit' | 'view',
    user: Number(relId(s.user)),
  }))
  return {
    archived: Boolean(note.archived),
    canEdit: mine || shares.some((s) => s.user === user.id && s.permission === 'edit'),
    color: note.color || 'default',
    content: note.content ?? '',
    createdAt: note.createdAt,
    drawing: parseDrawing(note.drawing),
    id: note.id,
    images: (note.images ?? [])
      .map((row) => row.image)
      .filter((m): m is Media => typeof m === 'object' && m !== null && Boolean(m.url))
      .map((m) => ({ height: m.height ?? null, id: m.id, url: m.url!, width: m.width ?? null })),
    isList: Boolean(note.isList),
    items: (note.checklist ?? []).map((row, i) => ({ done: Boolean(row.done), id: row.id ?? `i${i}`, text: row.text ?? '' })),
    labels: mine ? (note.labels ?? []).map((l) => Number(relId(l))) : [],
    links: (note.links ?? []).map((l) => ({
      description: l.description ?? null,
      hidden: Boolean(l.hidden),
      image: l.image ?? null,
      siteName: l.siteName ?? null,
      title: l.title ?? null,
      url: l.url,
    })),
    mine,
    order: note.order ?? new Date(note.createdAt).getTime(),
    owner,
    pinned: Boolean(note.pinned),
    reminderAt: note.reminderAt ?? null,
    ...nextReminder(note.reminderAt, note.recurrence),
    shares,
    title: note.title ?? '',
    trashedAt: note.trashedAt ?? null,
    updatedAt: note.updatedAt,
  }
}

/** The text a note's links are read from. */
export const noteText = (note: { checklist?: Note['checklist']; content?: null | string; title?: null | string }) =>
  [note.title ?? '', note.content ?? '', ...(note.checklist ?? []).map((i) => i.text ?? '')].join('\n')

/**
 * Previews for every link in the text: kept ones stay as they are (also hidden ones), new ones are
 * fetched. Returns null when nothing changed.
 */
export const refreshLinks = async (text: string, current: NoteLink[]): Promise<NoteLink[] | null> => {
  const urls = extractUrls(text)
  const known = new Map(current.map((l) => [l.url, l]))
  if (urls.length === current.length && urls.every((u, i) => current[i]?.url === u)) return null
  return Promise.all(
    urls.map(async (url) => known.get(url) ?? { ...(await fetchLinkPreview(url)), hidden: false }),
  )
}

/** Deletes the user's notes that have been in the trash longer than `NOTE_TRASH_DAYS`. */
export const purgeOldTrash = async (payload: Payload, user: User) => {
  const cutoff = new Date(Date.now() - NOTE_TRASH_DAYS * DAY).toISOString()
  await payload
    .delete({
      collection: 'notes',
      overrideAccess: true,
      where: { and: [{ owner: { equals: user.id } }, { trashedAt: { less_than: cutoff } }] },
    })
    .catch(() => null)
}
