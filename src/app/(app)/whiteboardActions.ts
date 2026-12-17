'use server'

import configPromise from '@payload-config'
import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { getPayload, type Payload } from 'payload'

import { relId, sameId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { anonymousId, signTicket, type RealtimeRole } from '@/lib/realtime/ticket'
import { NOTE_PALETTE } from '@/lib/noteTypes'
import {
  cleanElements,
  IMAGE_TYPES,
  MAX_FILE_BYTES,
  MAX_SCENE_BYTES,
  mergeElements,
  sceneOf,
} from '@/lib/whiteboard'
import type { User, Whiteboard } from '@/payload-types'

type Result = { error?: string; id?: number; ok?: boolean }

export type BoardFile = { created: number; dataURL: string; id: string; mimeType: string }

const payloadP = () => getPayload({ config: configPromise })

const cleanTitle = (title: string) => title.trim().replace(/\s+/g, ' ')

/** The board if the user may read it, and whether they may edit it. */
async function access(payload: Payload, user: User, id: number) {
  const doc = await payload
    .findByID({ collection: 'whiteboards', depth: 0, id, overrideAccess: false, user })
    .catch(() => null)
  if (!doc || doc.trashedAt) return null
  const isOwner = sameId(doc.owner, user.id)
  const share = (doc.shares ?? []).find((s) => sameId(s.user, user.id))
  return { canEdit: isOwner || share?.permission === 'edit', doc, isOwner }
}

/** A board by its public link (view only), or null while the link is off. */
async function byToken(payload: Payload, token: string): Promise<null | Whiteboard> {
  if (!/^[\w-]{16,64}$/.test(token)) return null
  const { docs } = await payload.find({
    collection: 'whiteboards',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { and: [{ shareToken: { equals: token } }, { trashedAt: { exists: false } }] },
  })
  return docs[0] ?? null
}

/** A new, empty whiteboard of the user's own, optionally tied to one of their projects. */
export async function createWhiteboard(title: string, projectId?: null | number): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const clean = cleanTitle(title)
  if (clean.length < 1 || clean.length > 120) return { error: t('whiteboard.badTitle') }
  const payload = await payloadP()
  try {
    const board = await payload.create({
      collection: 'whiteboards',
      data: { project: Number.isInteger(projectId) ? projectId : null, scene: { elements: [] }, title: clean },
      overrideAccess: false,
      user,
    })
    revalidatePath('/whiteboards')
    return { id: board.id, ok: true }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return { error: /member of this project/i.test(message) ? t('workspace.notAllowed') : t('common.error') }
  }
}

/** Renames a board (anyone who may edit it). */
export async function renameWhiteboard(id: number, title: string): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  const clean = cleanTitle(title)
  if (clean.length < 1 || clean.length > 120) return { error: t('whiteboard.badTitle') }
  const payload = await payloadP()
  const a = await access(payload, user, id)
  if (!a?.canEdit) return { error: t('workspace.notAllowed') }
  await payload.update({ collection: 'whiteboards', data: { title: clean }, depth: 0, id, overrideAccess: false, user })
  revalidatePath('/whiteboards')
  return { ok: true }
}

/** Deletes one of the user's own boards (and its images). */
export async function deleteWhiteboard(id: number): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  const payload = await payloadP()
  try {
    await payload.delete({ collection: 'whiteboards', id, overrideAccess: false, user })
  } catch {
    return { error: t('common.error') }
  }
  revalidatePath('/whiteboards')
  return { ok: true }
}

/**
 * Saves an editor's elements, merged element by element into the stored scene (see
 * `mergeElements`), so two editors saving at once never lose each other's work. `preview` is a
 * small SVG for the list: `null` clears it (the board is empty), a string replaces it, and
 * `undefined` (export failed) leaves the stored one untouched — never both at once.
 */
export async function saveScene(id: number, elements: unknown, preview?: null | string): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  const incoming = cleanElements(elements)
  const payload = await payloadP()
  const a = await access(payload, user, id)
  if (!a?.canEdit) return { error: t('workspace.notAllowed') }
  const merged = mergeElements(sceneOf(a.doc.scene).elements, incoming)
  if (JSON.stringify(merged).length > MAX_SCENE_BYTES) return { error: t('whiteboard.tooBig') }
  const svg =
    preview === null ? null : typeof preview === 'string' && preview.length < 400_000 && preview.startsWith('<svg') ? preview : undefined
  const write = (data: Partial<Whiteboard>) =>
    payload.update({ collection: 'whiteboards', data, depth: 0, id, overrideAccess: false, user })
  const scene = { elements: merged }
  try {
    await write({ scene, ...(svg !== undefined ? { preview: svg } : {}) })
  } catch (err) {
    payload.logger.error({ err, msg: `whiteboard ${id}: save failed` })
    // A rejected cover must not cost the drawing.
    try {
      await write({ scene })
    } catch {
      return { error: t('common.error') }
    }
  }
  return { ok: true }
}

/** The canvas background (editors only). */
export async function setWhiteboardColor(id: number, color: string): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id) || !Object.hasOwn(NOTE_PALETTE, color)) return { error: 'Unauthorized' }
  const payload = await payloadP()
  const a = await access(payload, user, id)
  if (!a?.canEdit) return { error: t('workspace.notAllowed') }
  await payload.update({ collection: 'whiteboards', data: { color }, depth: 0, id, overrideAccess: false, user })
  return { ok: true }
}

/** Stores images added to a board (editors only); files already stored are skipped. */
export async function saveFiles(id: number, files: BoardFile[]): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id) || !Array.isArray(files)) return { error: 'Unauthorized' }
  const payload = await payloadP()
  const a = await access(payload, user, id)
  if (!a?.canEdit) return { error: t('workspace.notAllowed') }
  const valid = files
    .slice(0, 20)
    .filter(
      (f) =>
        typeof f?.id === 'string' &&
        f.id.length <= 128 &&
        (IMAGE_TYPES as readonly string[]).includes(f.mimeType) &&
        typeof f.dataURL === 'string' &&
        f.dataURL.startsWith(`data:${f.mimeType}`) &&
        f.dataURL.length <= MAX_FILE_BYTES * 1.4,
    )
  // A skipped image would be lost on reload: say so.
  if (valid.length < files.length) return { error: t('whiteboard.imageRejected') }
  if (!valid.length) return { ok: true }
  const { docs } = await payload.find({
    collection: 'whiteboard-files',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { fileId: true },
    where: { and: [{ board: { equals: id } }, { fileId: { in: valid.map((f) => f.id) } }] },
  })
  const have = new Set(docs.map((d) => d.fileId))
  for (const f of valid.filter((f) => !have.has(f.id)))
    await payload.create({
      collection: 'whiteboard-files',
      data: { board: id, dataURL: f.dataURL, fileId: f.id, mimeType: f.mimeType },
      overrideAccess: true,
    })
  return { ok: true }
}

/** Images of a board by id, for anyone who may read it (or holds its public link). */
export async function loadFiles(ref: { id: number } | { token: string }, fileIds: string[]): Promise<BoardFile[]> {
  const payload = await payloadP()
  let boardId: null | number = null
  if ('token' in ref) boardId = (await byToken(payload, ref.token))?.id ?? null
  else {
    const user = await getCurrentUser()
    if (user && Number.isInteger(ref.id)) boardId = (await access(payload, user, ref.id))?.doc.id ?? null
  }
  const ids = (Array.isArray(fileIds) ? fileIds : []).filter((f) => typeof f === 'string').slice(0, 200)
  if (!boardId || !ids.length) return []
  const { docs } = await payload.find({
    collection: 'whiteboard-files',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { and: [{ board: { equals: boardId } }, { fileId: { in: ids } }] },
  })
  return docs.map((d) => ({ created: Date.parse(d.createdAt), dataURL: d.dataURL, id: d.fileId, mimeType: d.mimeType }))
}

/**
 * Turns the board's view-only public link on (a new random token), off, or replaces it (the old
 * link stops working). Owner only.
 */
export async function setWhiteboardLink(id: number, action: 'off' | 'on' | 'renew'): Promise<{ error?: string; token?: null | string }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: t('common.error') }
  const payload = await payloadP()
  const a = await access(payload, user, id)
  if (!a?.isOwner) return { error: t('whiteboard.link.notAllowed') }
  const token =
    action === 'off' ? null : action === 'on' && a.doc.shareToken ? a.doc.shareToken : randomBytes(18).toString('base64url')
  await payload.update({ collection: 'whiteboards', data: { shareToken: token }, depth: 0, id, overrideAccess: true })
  revalidatePath(`/whiteboards/${id}`)
  revalidatePath('/whiteboards')
  return { token }
}

/**
 * A ticket for the board's live room: edit for the owner and edit shares, view for view shares
 * and public-link viewers (anonymous). Asked again on every (re)connect, so revoked access or a
 * turned-off link stops working at the next connection.
 */
export async function whiteboardTicket(
  ref: { id: number } | { token: string },
): Promise<{ error?: string; me?: string; role?: RealtimeRole; ticket?: string }> {
  const payload = await payloadP()
  if ('token' in ref) {
    const board = await byToken(payload, ref.token)
    if (!board) return { error: 'gone' }
    const { t } = await getI18n()
    const sub = anonymousId()
    const ticket = await signTicket({ avatar: null, name: t('whiteboard.guest'), role: 'view', room: `wb:${board.id}`, sub })
    return { me: sub, role: 'view', ticket }
  }
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(ref.id)) return { error: 'Unauthorized' }
  const a = await access(payload, user, ref.id)
  if (!a) return { error: 'gone' }
  const role: RealtimeRole = a.canEdit ? 'edit' : 'view'
  const avatarRel = (user as { avatar?: unknown }).avatar
  const avatar = typeof avatarRel === 'object' && avatarRel ? ((avatarRel as { url?: null | string }).url ?? null) : null
  const ticket = await signTicket({
    avatar,
    name: user.name || user.mobile,
    role,
    room: `wb:${a.doc.id}`,
    sub: String(relId(user.id)),
  })
  return { me: String(user.id), role, ticket }
}
