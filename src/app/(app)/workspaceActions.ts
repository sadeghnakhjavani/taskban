'use server'

import configPromise from '@payload-config'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { memberRows } from '@/collections/taskban/Workspaces'
import { getCurrentUser } from '@/lib/auth/currentUser'
import type { MessageKey } from '@/lib/i18n/messages'
import { getI18n } from '@/lib/i18n/server'
import { getMemberships } from '@/lib/workspace'

type Result = { error?: string; id?: number; ok?: boolean }

/** `logo`: a media id (uploaded by the form), null to remove it, undefined to leave it. */
type WorkspaceForm = { color?: string; logo?: null | number; name: string }

const cleanName = (name: unknown) => String(name ?? '').trim().replace(/\s+/g, ' ')
const cleanColor = (color: unknown) =>
  /^#[0-9a-f]{6}$/i.test(String(color ?? '')) ? String(color).toLowerCase() : null
const logoData = (logo: unknown) => (logo === null || Number.isInteger(logo) ? { logo: logo as null | number } : {})

const failure = (err: unknown, t: (key: MessageKey) => string): Result => {
  const message = err instanceof Error ? err.message : ''
  return { error: /forbidden|not allowed|only the owner|limit/i.test(message) ? t('workspace.notAllowed') : t('common.error') }
}

const done = (result: Result = { ok: true }) => {
  revalidatePath('/', 'layout')
  return result
}

/** Makes one of the user's workspaces the one the app shows. */
export async function switchWorkspace(workspaceId: number): Promise<Result> {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(workspaceId)) return { error: 'Unauthorized' }
  if (!(await getMemberships(user)).some((w) => w.id === workspaceId)) return { error: 'Not found' }
  const payload = await getPayload({ config: configPromise })
  await payload.update({
    collection: 'users',
    id: user.id,
    data: { activeWorkspace: workspaceId },
    overrideAccess: false,
    user,
    context: { skipActivity: true },
  })
  return done()
}

/** A new workspace owned by the user (free plan: `FREE_PLAN.workspaces`), made active. */
export async function createWorkspace(form: WorkspaceForm): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const clean = cleanName(form.name)
  if (clean.length < 2 || clean.length > 80) return { error: t('workspace.nameInvalid') }
  const payload = await getPayload({ config: configPromise })
  try {
    const ws = await payload.create({
      collection: 'workspaces',
      data: { color: cleanColor(form.color), members: [], name: clean, owner: user.id, ...logoData(form.logo) },
      overrideAccess: false,
      user,
    })
    await payload.update({
      collection: 'users',
      id: user.id,
      data: { activeWorkspace: ws.id },
      overrideAccess: false,
      user,
      context: { skipActivity: true },
    })
    return done({ id: ws.id, ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return { error: /limit|forbidden|not allowed/i.test(message) ? t('workspace.limit') : t('common.error') }
  }
}

/** Name, colour and logo of a workspace (its owner: collection access decides). */
export async function updateWorkspace(id: number, form: WorkspaceForm): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  if (!Number.isInteger(id)) return { error: t('common.error') }
  const name = cleanName(form.name)
  if (name.length < 2 || name.length > 80) return { error: t('workspace.nameInvalid') }

  const payload = await getPayload({ config: configPromise })
  try {
    await payload.update({
      collection: 'workspaces',
      id,
      data: { color: cleanColor(form.color), name, ...logoData(form.logo) },
      overrideAccess: false,
      user,
    })
    return done()
  } catch (err) {
    return failure(err, t)
  }
}

/** Removes a member from a workspace (and so from its projects). The owner only. */
export async function removeMember(workspaceId: number, memberId: number): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(workspaceId) || !Number.isInteger(memberId)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  try {
    const ws = await payload.findByID({ collection: 'workspaces', id: workspaceId, depth: 0, overrideAccess: false, user })
    if (String(relId(ws.owner)) === String(memberId)) return { error: t('workspace.notAllowed') }
    const members = memberRows(ws).filter((m) => m.user !== memberId)
    await payload.update({ collection: 'workspaces', id: workspaceId, data: { members }, overrideAccess: false, user })
    return done()
  } catch (err) {
    return failure(err, t)
  }
}

/** Deletes an empty workspace (its owner; the collection refuses while it has projects). */
export async function deleteWorkspace(workspaceId: number): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(workspaceId)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  try {
    await payload.delete({ collection: 'workspaces', id: workspaceId, overrideAccess: false, user })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return { error: /projects first/i.test(message) ? t('workspace.delete.hasProjects') : failure(err, t).error }
  }
  return done()
}
