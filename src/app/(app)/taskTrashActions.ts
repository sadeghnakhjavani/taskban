'use server'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { mayTrashTask, WITH_TRASHED } from '@/lib/taskTrash'

type Result = { error?: string; ok?: boolean }

/** The card, as the signed-in user may see it (in the trash or not), with who may trash it. */
const own = async (taskId: number) => {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(taskId)) return null
  const payload = await getPayload({ config: configPromise })
  const task = await payload
    .findByID({
      collection: 'tasks',
      context: WITH_TRASHED,
      depth: 0,
      disableErrors: true,
      id: taskId,
      overrideAccess: false,
      select: { createdBy: true, project: true, trashedAt: true },
      user,
    })
    .catch(() => null)
  if (!task || !(await mayTrashTask(payload, user, task))) return null
  return { payload, task, user }
}

/** Moves a card to the trash (its creator or a project admin). */
export async function trashTask(taskId: number): Promise<Result> {
  const { t } = await getI18n()
  const found = await own(taskId)
  if (!found || found.task.trashedAt) return { error: t('card.delete.onlyCreatorOrAdmin') }
  try {
    await found.payload.update({
      collection: 'tasks',
      data: { trashedAt: new Date().toISOString() },
      depth: 0,
      id: taskId,
      overrideAccess: true,
      user: found.user,
    })
  } catch {
    return { error: t('card.delete.failed') }
  }
  return { ok: true }
}

/** Brings a card back from the trash to its column. */
export async function restoreTask(taskId: number): Promise<Result> {
  const { t } = await getI18n()
  const found = await own(taskId)
  if (!found || !found.task.trashedAt) return { error: t('common.error') }
  try {
    await found.payload.update({
      collection: 'tasks',
      context: WITH_TRASHED,
      data: { trashedAt: null },
      depth: 0,
      id: taskId,
      overrideAccess: true,
      user: found.user,
    })
  } catch {
    return { error: t('common.error') }
  }
  return { ok: true }
}

/** Deletes a trashed card for good, with its comments and files. */
export async function deleteTaskForever(taskId: number): Promise<Result> {
  const { t } = await getI18n()
  const found = await own(taskId)
  if (!found || !found.task.trashedAt) return { error: t('common.error') }
  try {
    await found.payload.delete({
      collection: 'tasks',
      context: WITH_TRASHED,
      id: taskId,
      overrideAccess: true,
      user: found.user,
    })
  } catch {
    return { error: t('common.error') }
  }
  return { ok: true }
}

/** Deletes for good every trashed card in these projects that the user may delete. */
export async function emptyTaskTrash(projectIds: number[]): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  const ids = projectIds.filter((id) => Number.isInteger(id))
  if (!user || !ids.length) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    const { docs } = await payload.find({
      collection: 'tasks',
      context: WITH_TRASHED,
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { createdBy: true, project: true },
      user,
      where: { and: [{ project: { in: ids } }, { trashedAt: { exists: true } }] },
    })
    for (const task of docs)
      if (await mayTrashTask(payload, user, task))
        await payload.delete({
          collection: 'tasks',
          context: WITH_TRASHED,
          id: task.id,
          overrideAccess: true,
          user,
        })
  } catch {
    return { error: t('common.error') }
  }
  return { ok: true }
}
