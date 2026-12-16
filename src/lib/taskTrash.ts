import { createLocalReq, type Payload, type PayloadRequest } from 'payload'

import { projectRole } from '@/access/taskban/projectAccess'
import { relId, sameId } from '@/access/taskban/roles'
import { PERSONAL_TRASH_DAYS } from '@/lib/personalTrash'
import type { Task, User } from '@/payload-types'

/** Reads that reach cards in the trash too (see `liveOnly` in the Tasks collection). */
export const WITH_TRASHED = { trashedTasks: true } as const

/** The card's creator or an admin of its project (the workspace owner is one in every project). */
export const mayTrashTask = async (
  payload: Payload,
  user: User,
  task: Pick<Task, 'createdBy' | 'project'>,
) => {
  if (sameId(task.createdBy, user.id)) return true
  const req = await createLocalReq(
    { user: { ...user, collection: 'users' } as PayloadRequest['user'] & object },
    payload,
  )
  return (await projectRole(req, relId(task.project))) === 'admin'
}

/** Deletes these projects' cards that have been in the trash longer than the limit. */
export const purgeOldTaskTrash = async (payload: Payload, projectIds: number[]) => {
  if (!projectIds.length) return
  const cutoff = new Date(Date.now() - PERSONAL_TRASH_DAYS * 86_400_000).toISOString()
  await payload
    .delete({
      collection: 'tasks',
      context: WITH_TRASHED,
      overrideAccess: true,
      where: { and: [{ project: { in: projectIds } }, { trashedAt: { less_than: cutoff } }] },
    })
    .catch(() => null)
}
