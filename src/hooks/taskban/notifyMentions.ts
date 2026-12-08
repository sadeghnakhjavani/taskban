import type { CollectionAfterChangeHook } from 'payload'

import { userId, relId } from '@/access/taskban/roles'

/**
 * Phase-1 stub: writes in-app `notifications` rows for newly mentioned members.
 * Push (FCM) delivery arrives in phase 4.
 */
export const notifyMentions: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  const before = new Set(
    operation === 'update' ? ((previousDoc?.mentions ?? []) as unknown[]).map((m) => String(relId(m))) : [],
  )
  const author = userId(req.user)
  const targets = ((doc.mentions ?? []) as unknown[])
    .map((m) => relId(m))
    .filter((id): id is number => id !== null && !before.has(String(id)) && String(id) !== String(author))

  for (const recipient of targets) {
    await req.payload.create({
      collection: 'notifications',
      data: {
        recipient,
        type: 'mention',
        data: { commentId: doc.id, taskId: relId(doc.task), projectId: relId(doc.project), by: author },
      },
      overrideAccess: true,
      depth: 0,
      req,
    })
  }
  return doc
}
