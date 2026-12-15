'use server'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { noteText, refreshLinks, toNoteDTO } from '@/lib/notes'
import type { NoteDTO, NoteItem, NoteLabelDTO, NotePatch } from '@/lib/noteTypes'
import type { Note } from '@/payload-types'
import { parseDrawing } from '@/lib/drawing'
import { parseRecurrence } from '@/lib/recurrence'

type Result<T> = { data?: T; error?: string }

const context = async () => {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  const payload = await getPayload({ config: configPromise })
  return { payload, t, user }
}

const cleanItems = (items: NoteItem[]) =>
  items
    .filter((i) => String(i.text ?? '').trim()) // an empty list row is never saved
    .slice(0, 500)
    .map((i) => ({ done: Boolean(i.done), id: String(i.id).slice(0, 40), text: String(i.text ?? '').slice(0, 2000) }))

/** Payload data for a client patch (only the fields it carries). */
const toData = (patch: NotePatch): Partial<Note> => {
  const data: Partial<Note> = {}
  if (patch.title !== undefined) data.title = String(patch.title).slice(0, 1000)
  if (patch.content !== undefined) data.content = String(patch.content).slice(0, 20000)
  if (patch.color !== undefined) data.color = String(patch.color)
  if (patch.pinned !== undefined) data.pinned = Boolean(patch.pinned)
  if (patch.archived !== undefined) data.archived = Boolean(patch.archived)
  if (patch.isList !== undefined) data.isList = Boolean(patch.isList)
  if (patch.items !== undefined) data.checklist = cleanItems(patch.items)
  if (patch.drawing !== undefined) data.drawing = parseDrawing(patch.drawing)
  if (patch.images !== undefined) data.images = patch.images.filter(Number.isInteger).slice(0, 12).map((image) => ({ image }))
  if (patch.labels !== undefined) data.labels = patch.labels.filter(Number.isInteger)
  if (patch.order !== undefined && Number.isFinite(patch.order)) data.order = patch.order
  if (patch.reminderAt !== undefined)
    data.reminderAt = patch.reminderAt && !Number.isNaN(Date.parse(patch.reminderAt)) ? new Date(patch.reminderAt).toISOString() : null
  if (patch.recurrence !== undefined) data.recurrence = parseRecurrence(patch.recurrence)
  if (patch.trashed !== undefined) data.trashedAt = patch.trashed ? new Date().toISOString() : null
  return data
}

const errorText = (err: unknown, t: (k: 'common.error' | 'plan.limitNote') => string) =>
  err instanceof Error && /limit/i.test(err.message) ? t('plan.limitNote') : t('common.error')

/** A new note of the user's own (Keep's "Take a note…"). */
export async function createNote(patch: NotePatch): Promise<Result<NoteDTO>> {
  const { payload, t, user } = await context()
  if (!user) return { error: 'Unauthorized' }
  const data = { ...toData(patch), trashedAt: null }
  // A completely empty note is never created.
  if (!data.title?.trim() && !data.content?.trim() && !data.checklist?.length && !data.images?.length && !(data.drawing as { strokes?: unknown[] } | null)?.strokes?.length)
    return { error: t('common.error') }
  data.order ??= Date.now()
  try {
    const links = await refreshLinks(noteText(data), [])
    const doc = await payload.create({
      collection: 'notes',
      data: { ...data, ...(links ? { links } : {}) },
      depth: 1,
      overrideAccess: false,
      user,
    })
    return { data: toNoteDTO(doc, user) }
  } catch (err) {
    return { error: errorText(err, t) }
  }
}

/** Saves a change; link previews are fetched for links new to the text. */
export async function updateNote(id: number, patch: NotePatch): Promise<Result<NoteDTO>> {
  const { payload, t, user } = await context()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  try {
    const current = await payload.findByID({ collection: 'notes', id, depth: 0, overrideAccess: false, user })
    const data = toData(patch)
    if (patch.title !== undefined || patch.content !== undefined || patch.items !== undefined) {
      const merged = { checklist: data.checklist ?? current.checklist, content: data.content ?? current.content, title: data.title ?? current.title }
      const links = await refreshLinks(noteText(merged), toNoteDTO(current, user).links)
      if (links) data.links = links
    }
    const doc = await payload.update({ collection: 'notes', id, data, depth: 1, overrideAccess: false, user })
    return { data: toNoteDTO(doc, user) }
  } catch (err) {
    return { error: errorText(err, t) }
  }
}

/** Hides (or shows again) one link's preview card. */
export async function setLinkHidden(id: number, url: string, hidden: boolean): Promise<Result<NoteDTO>> {
  const { payload, t, user } = await context()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  try {
    const current = await payload.findByID({ collection: 'notes', id, depth: 0, overrideAccess: false, user })
    const links = (current.links ?? []).map((l) => ({ ...l, hidden: l.url === url ? hidden : l.hidden }))
    const doc = await payload.update({ collection: 'notes', id, data: { links }, depth: 1, overrideAccess: false, user })
    return { data: toNoteDTO(doc, user) }
  } catch {
    return { error: t('common.error') }
  }
}

/** Same change on several notes (multi-select toolbar). */
export async function updateNotes(ids: number[], patch: NotePatch): Promise<Result<NoteDTO[]>> {
  const out: NoteDTO[] = []
  for (const id of ids.slice(0, 200)) {
    const res = await updateNote(id, patch)
    if (res.error) return { data: out, error: res.error }
    if (res.data) out.push(res.data)
  }
  return { data: out }
}

/** "Make a copy": the user's own new note with the same content. */
export async function copyNote(id: number): Promise<Result<NoteDTO>> {
  const { payload, t, user } = await context()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  try {
    const src = await payload.findByID({ collection: 'notes', id, depth: 0, overrideAccess: false, user })
    const doc = await payload.create({
      collection: 'notes',
      data: {
        checklist: (src.checklist ?? []).map(({ done, text }) => ({ done, text })),
        color: src.color,
        content: src.content,
        drawing: src.drawing,
        images: (src.images ?? []).map(({ image }) => ({ image })),
        isList: src.isList,
        labels: String(src.owner) === String(user.id) ? src.labels : [],
        links: (src.links ?? []).map(({ id: _id, ...l }) => l),
        order: Date.now(),
        title: src.title,
      },
      depth: 1,
      overrideAccess: false,
      user,
    })
    return { data: toNoteDTO(doc, user) }
  } catch (err) {
    return { error: errorText(err, t) }
  }
}

/** Deletes notes for good (owner only, from the trash). */
export async function deleteNotes(ids: number[]): Promise<Result<number[]>> {
  const { payload, t, user } = await context()
  if (!user) return { error: 'Unauthorized' }
  const done: number[] = []
  for (const id of ids.filter(Number.isInteger).slice(0, 500)) {
    try {
      await payload.delete({ collection: 'notes', id, overrideAccess: false, user })
      done.push(id)
    } catch {
      return { data: done, error: t('common.error') }
    }
  }
  return { data: done }
}

// ---- Labels ----

export async function createNoteLabel(name: string): Promise<Result<NoteLabelDTO>> {
  const { payload, t, user } = await context()
  if (!user) return { error: 'Unauthorized' }
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 50)
  if (!clean) return { error: t('common.error') }
  try {
    const doc = await payload.create({ collection: 'note-labels', data: { name: clean }, overrideAccess: false, user })
    return { data: { id: doc.id, name: doc.name } }
  } catch (err) {
    return { error: err instanceof Error && /exists/i.test(err.message) ? t('notes.labelExists') : t('common.error') }
  }
}

export async function renameNoteLabel(id: number, name: string): Promise<Result<NoteLabelDTO>> {
  const { payload, t, user } = await context()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 50)
  if (!clean) return { error: t('common.error') }
  try {
    const doc = await payload.update({ collection: 'note-labels', id, data: { name: clean }, overrideAccess: false, user })
    return { data: { id: doc.id, name: doc.name } }
  } catch (err) {
    return { error: err instanceof Error && /exists/i.test(err.message) ? t('notes.labelExists') : t('common.error') }
  }
}

export async function deleteNoteLabel(id: number): Promise<Result<number>> {
  const { payload, t, user } = await context()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  try {
    await payload.delete({ collection: 'note-labels', id, overrideAccess: false, user })
    return { data: id }
  } catch {
    return { error: t('common.error') }
  }
}
