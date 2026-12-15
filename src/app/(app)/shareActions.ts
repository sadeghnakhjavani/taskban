'use server'

import configPromise from '@payload-config'
import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { sameId } from '@/access/taskban/roles'
import { findOrCreateUserByMobile } from '@/collections/taskban/Workspaces'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { userReq } from '@/lib/auth/userReq'
import { getI18n } from '@/lib/i18n/server'
import { mindmapDoc, type MindMapDoc } from '@/lib/mindmapDoc'
import { normalizeIranMobile } from '@/lib/mobile/normalize'
import type { Colleague } from '@/lib/workspace'

export type SharePermission = 'edit' | 'view'
export type ShareRow = { permission: SharePermission; user: number }
/** A person invited by mobile number in the share dialog (maybe not signed up yet). */
export type ShareInvite = { mobile: string; permission: SharePermission }

type Result = { error?: string; id?: number; ok?: boolean; people?: Colleague[]; rows?: ShareRow[] }

const PATHS = { mindmaps: '/mindmaps', notes: '/notes', whiteboards: '/whiteboards' } as const

/**
 * Who a personal note, mind map or whiteboard is shared with (its owner only; the collection hook allows
 * only people the owner works with).
 */
export async function setShares(
  collection: keyof typeof PATHS,
  id: number,
  shares: ShareRow[],
  invites: ShareInvite[] = [],
): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id) || !(collection in PATHS)) return { error: 'Unauthorized' }
  const perm = (p: unknown) => (p === 'edit' ? ('edit' as const) : ('view' as const))
  const clean = new Map<number, SharePermission>()
  for (const s of shares) if (Number.isInteger(s.user) && s.user !== user.id) clean.set(s.user, perm(s.permission))
  const payload = await getPayload({ config: configPromise })
  try {
    const doc = await payload.findByID({ collection, id, depth: 0, overrideAccess: false, user })
    if (String(typeof doc.owner === 'object' ? doc.owner?.id : doc.owner) !== String(user.id))
      return { error: t('workspace.notAllowed') }

    // People added by mobile: their account, created (free plan, signs in with a code) when new.
    const req = await userReq(user)
    const invited: Colleague[] = []
    for (const inv of invites.slice(0, 20)) {
      const mobile = normalizeIranMobile(inv.mobile)
      if (!mobile) return { error: t('share.badMobile') }
      const { user: person } = await findOrCreateUserByMobile(req, mobile)
      if (person.id === user.id) continue
      clean.set(person.id, perm(inv.permission))
      invited.push({ avatarUrl: null, id: person.id, mobile: person.mobile, name: person.name ?? null })
    }

    const rows = [...clean].map(([u, permission]) => ({ permission, user: u }))
    await payload.update({
      collection,
      id,
      // Sharing is not an edit of the content: an open mind map must still be able to save.
      context: { keepVersion: true, shareInvitees: invited.map((p) => p.id) },
      data: { shares: rows },
      overrideAccess: false,
      user,
    })
    const before = new Set((doc.shares ?? []).map((s) => String(typeof s.user === 'object' ? s.user?.id : s.user)))
    for (const row of rows.filter((r) => !before.has(String(r.user))))
      await payload.create({
        collection: 'notifications',
        data: { data: { collection, id, title: doc.title ?? '', from: user.name ?? null }, recipient: row.user, type: 'shared' },
        overrideAccess: true,
      })
    revalidatePath(PATHS[collection])
    return { ok: true, people: invited, rows }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return { error: /work with/i.test(message) ? t('share.strangers') : message && /[\u0600-\u06FF]/.test(message) ? message : t('common.error') }
  }
}

/** A new, empty mind map of the user's own. */
export async function createMindmap(title: string): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const clean = title.trim().replace(/\s+/g, ' ')
  if (clean.length < 1 || clean.length > 120) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    const map = await payload.create({
      collection: 'mindmaps',
      data: { data: { ...mindmapDoc(null, clean) }, title: clean },
      overrideAccess: false,
      user,
    })
    revalidatePath('/mindmaps')
    return { id: map.id, ok: true }
  } catch {
    return { error: t('common.error') }
  }
}

/**
 * Saves a mind map the user may edit. `version` is the one they started from: if someone else saved
 * meanwhile, nothing is overwritten. `preview` is a small SVG for the list: a string replaces the
 * stored cover, `undefined` (the editor could not render one) leaves it untouched.
 */
export async function saveMindmap(
  id: number,
  version: number,
  doc: MindMapDoc,
  preview?: string,
): Promise<Result & { version?: number }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id) || !Number.isInteger(version) || !doc?.root?.data)
    return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  const svg = typeof preview === 'string' && preview.length < 400_000 && preview.startsWith('<svg') ? preview : undefined
  try {
    const saved = await payload.update({
      collection: 'mindmaps',
      id,
      data: { data: { layout: doc.layout, root: doc.root, theme: doc.theme }, version, ...(svg !== undefined ? { preview: svg } : {}) },
      overrideAccess: false,
      user,
    })
    revalidatePath('/mindmaps')
    return { ok: true, version: saved.version ?? version + 1 }
  } catch (err) {
    const status = (err as { status?: number })?.status
    return { error: t(status === 409 ? 'mindmaps.conflict' : 'common.error') }
  }
}

/** Renames one of the user's own mind maps. */
export async function renameMindmap(id: number, title: string): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  const clean = title.trim().replace(/\s+/g, ' ')
  if (clean.length < 1 || clean.length > 120) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    const map = await payload.findByID({ collection: 'mindmaps', depth: 0, id, overrideAccess: false, user })
    if (String(typeof map.owner === 'object' ? map.owner?.id : map.owner) !== String(user.id))
      return { error: t('workspace.notAllowed') }
    await payload.update({
      collection: 'mindmaps',
      context: { keepVersion: true },
      data: { title: clean },
      id,
      overrideAccess: false,
      user,
    })
  } catch {
    return { error: t('common.error') }
  }
  revalidatePath('/mindmaps')
  return { ok: true }
}

/** Deletes one of the user's own mind maps. */
export async function deleteMindmap(id: number): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  try {
    await payload.delete({ collection: 'mindmaps', id, overrideAccess: false, user })
  } catch {
    return { error: t('common.error') }
  }
  revalidatePath('/mindmaps')
  return { ok: true }
}

/**
 * Turns a mind map's view-only public link (`/mm/<token>`) on (a new random token), off, or
 * replaces it (the old link stops working). Owner only.
 */
export async function setMindmapLink(
  id: number,
  action: 'off' | 'on' | 'renew',
): Promise<{ error?: string; token?: null | string }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  const map = await payload
    .findByID({ collection: 'mindmaps', depth: 0, id, overrideAccess: false, select: { owner: true, shareToken: true, trashedAt: true }, user })
    .catch(() => null)
  if (!map || map.trashedAt || !sameId(map.owner, user.id)) return { error: t('mindmaps.link.notAllowed') }
  const token =
    action === 'off' ? null : action === 'on' && map.shareToken ? map.shareToken : randomBytes(18).toString('base64url')
  await payload.update({ collection: 'mindmaps', data: { shareToken: token }, depth: 0, id, overrideAccess: true })
  revalidatePath(`/mindmaps/${id}`)
  revalidatePath('/mindmaps')
  return { token }
}
