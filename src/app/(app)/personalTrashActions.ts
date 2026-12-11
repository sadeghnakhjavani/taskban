'use server'

import configPromise from '@payload-config'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { sameId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { type CalendarPrefs, cleanCalendarPrefs, type PersonalKind } from '@/lib/personalTrash'
import { workspaceRoleOf } from '@/lib/workspace'

type Result = { error?: string; ok?: boolean }

const KINDS: PersonalKind[] = ['meetings', 'mindmaps', 'whiteboards']
const isKind = (value: unknown): value is PersonalKind => KINDS.includes(value as PersonalKind)

/**
 * The user's item they may trash or delete: the owner of a mind map or whiteboard, the creator
 * or workspace owner of a meeting (a collaborator never does it to someone else's). Or null.
 */
const ownItem = async (kind: PersonalKind, id: number) => {
  const user = await getCurrentUser()
  if (!user || !isKind(kind) || !Number.isInteger(id)) return null
  const payload = await getPayload({ config: configPromise })
  if (kind === 'meetings') {
    const meeting = await payload
      .findByID({ collection: 'meetings', depth: 0, id, overrideAccess: false, select: { createdBy: true, workspace: true }, user })
      .catch(() => null)
    if (!meeting) return null
    const may = sameId(meeting.createdBy, user.id) || (await workspaceRoleOf(user, meeting.workspace)) === 'owner'
    return may ? { payload, user } : null
  }
  const doc = await payload
    .findByID({ collection: kind, depth: 0, id, overrideAccess: false, select: { owner: true }, user })
    .catch(() => null)
  return doc && 'owner' in doc && sameId(doc.owner, user.id) ? { payload, user } : null
}

/** Moves one of the user's own items to the trash, or brings it back. */
export async function setPersonalTrashed(kind: PersonalKind, id: number, trashed: boolean): Promise<Result> {
  const { t } = await getI18n()
  const own = await ownItem(kind, id)
  if (!own) return { error: t('common.error') }
  try {
    await own.payload.update({
      collection: kind,
      data: { trashedAt: trashed ? new Date().toISOString() : null },
      depth: 0,
      id,
      overrideAccess: false,
      user: own.user,
    })
  } catch {
    return { error: t('common.error') }
  }
  revalidatePath(`/${kind}`)
  return { ok: true }
}

/** Deletes one trashed item for good. */
export async function deletePersonalForever(kind: PersonalKind, id: number): Promise<Result> {
  const { t } = await getI18n()
  const own = await ownItem(kind, id)
  if (!own) return { error: t('common.error') }
  try {
    await own.payload.delete({ collection: kind, id, overrideAccess: false, user: own.user })
  } catch {
    return { error: t('common.error') }
  }
  revalidatePath(`/${kind}`)
  return { ok: true }
}

/**
 * Deletes everything of the user's in that trash. For meetings (of one workspace) that is the
 * workspace owner's: all of it; anyone else's: the meetings they created.
 */
export async function emptyPersonalTrash(kind: PersonalKind, workspaceId?: number): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !isKind(kind)) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    if (kind === 'meetings') {
      if (!Number.isInteger(workspaceId)) return { error: t('common.error') }
      const owner = (await workspaceRoleOf(user, workspaceId)) === 'owner'
      await payload.delete({
        collection: 'meetings',
        overrideAccess: true,
        where: {
          and: [
            { workspace: { equals: workspaceId } },
            { trashedAt: { exists: true } },
            ...(owner ? [] : [{ createdBy: { equals: user.id } }]),
          ],
        },
      })
    } else {
      await payload.delete({
        collection: kind,
        overrideAccess: true,
        where: { and: [{ owner: { equals: user.id } }, { trashedAt: { exists: true } }] },
      })
    }
  } catch {
    return { error: t('common.error') }
  }
  revalidatePath(`/${kind}`)
  return { ok: true }
}

/** Remembers which calendars «تقویم من» shows, on the user's account. */
export async function saveCalendarPrefs(prefs: CalendarPrefs): Promise<Result> {
  const user = await getCurrentUser()
  if (!user) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  try {
    // Straight to this one field, so the user's other fields and their hooks are not involved.
    await payload.update({
      collection: 'users',
      data: { calendarPrefs: cleanCalendarPrefs(prefs) },
      depth: 0,
      id: user.id,
      overrideAccess: true,
    })
  } catch {
    return { error: 'error' }
  }
  return { ok: true }
}
