'use server'

import configPromise from '@payload-config'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'

export type SharePermission = 'edit' | 'view'
export type ShareRow = { permission: SharePermission; user: number }

type Result = { error?: string; id?: number; ok?: boolean }

const PATHS = { mindmaps: '/mindmaps', notes: '/notes' } as const

/**
 * Who a personal note or mind map is shared with (its owner only; the collection hook allows
 * only people the owner works with).
 */
export async function setShares(
  collection: 'mindmaps' | 'notes',
  id: number,
  shares: ShareRow[],
): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id) || !(collection in PATHS)) return { error: 'Unauthorized' }
  const clean = shares
    .filter((s) => Number.isInteger(s.user) && s.user !== user.id)
    .map((s) => ({ permission: s.permission === 'edit' ? ('edit' as const) : ('view' as const), user: s.user }))
  const payload = await getPayload({ config: configPromise })
  try {
    const doc = await payload.findByID({ collection, id, depth: 0, overrideAccess: false, user })
    if (String(typeof doc.owner === 'object' ? doc.owner?.id : doc.owner) !== String(user.id))
      return { error: t('workspace.notAllowed') }
    await payload.update({ collection, id, data: { shares: clean }, overrideAccess: false, user })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return { error: /work with/i.test(message) ? t('share.strangers') : t('common.error') }
  }
  revalidatePath(PATHS[collection])
  return { ok: true }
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
      data: { data: { nodes: [{ id: 'root', text: clean }] }, title: clean },
      overrideAccess: false,
      user,
    })
    revalidatePath('/mindmaps')
    return { id: map.id, ok: true }
  } catch {
    return { error: t('common.error') }
  }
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
