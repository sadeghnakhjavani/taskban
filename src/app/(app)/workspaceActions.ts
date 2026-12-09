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

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/gif']
const MAX_IMAGE = 2 * 1024 * 1024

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
export async function createWorkspace(name: string): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const clean = name.trim().replace(/\s+/g, ' ')
  if (clean.length < 2 || clean.length > 80) return { error: t('workspace.nameInvalid') }
  const payload = await getPayload({ config: configPromise })
  try {
    const ws = await payload.create({
      collection: 'workspaces',
      data: { members: [], name: clean, owner: user.id },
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

const uploadImage = async (file: FormDataEntryValue | null, alt: string, user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) => {
  if (!(file instanceof File) || !file.size) return undefined
  if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE) throw new Error('image')
  const payload = await getPayload({ config: configPromise })
  const media = await payload.create({
    collection: 'media',
    data: { alt },
    file: { data: Buffer.from(await file.arrayBuffer()), mimetype: file.type, name: file.name, size: file.size },
    overrideAccess: false,
    user,
  })
  return media.id
}

/**
 * Name, colour, logo and avatar of a workspace (its owner/admins: collection access decides).
 * Form: `id`, `name`, `color`, files `logo` / `avatar`, and `clearLogo` / `clearAvatar`.
 */
export async function updateWorkspace(_: unknown, form: FormData): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const id = Number(form.get('id'))
  const name = String(form.get('name') ?? '').trim().replace(/\s+/g, ' ')
  if (!Number.isInteger(id)) return { error: t('common.error') }
  if (name.length < 2 || name.length > 80) return { error: t('workspace.nameInvalid') }
  const color = String(form.get('color') ?? '').trim()

  const payload = await getPayload({ config: configPromise })
  try {
    const [logo, avatar] = await Promise.all([
      uploadImage(form.get('logo'), name, user),
      uploadImage(form.get('avatar'), name, user),
    ])
    await payload.update({
      collection: 'workspaces',
      id,
      data: {
        color: /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : null,
        name,
        ...(logo !== undefined ? { logo } : form.get('clearLogo') ? { logo: null } : {}),
        ...(avatar !== undefined ? { avatar } : form.get('clearAvatar') ? { avatar: null } : {}),
      },
      overrideAccess: false,
      user,
    })
    return done()
  } catch (err) {
    if (err instanceof Error && err.message === 'image') return { error: t('workspace.imageInvalid') }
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
