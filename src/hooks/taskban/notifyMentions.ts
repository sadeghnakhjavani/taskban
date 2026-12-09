import type { CollectionAfterChangeHook } from 'payload'

import { userId, relId } from '@/access/taskban/roles'

const idsOf = (list: unknown) =>
  ((Array.isArray(list) ? list : []) as unknown[])
    .map(relId)
    .filter((id): id is number => typeof id === 'number')

/**
 * In-app `notifications` for a comment, one row per person at most:
 * - a reply notifies the author of the comment it answers (`reply`);
 * - everyone else mentioned gets `mention` (the replied-to author is not notified twice, even when
 *   also mentioned); nobody is notified about their own comment.
 * Editing a comment notifies only people newly mentioned in it. Push delivery comes later.
 */
export const notifyMentions: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  const author = relId(doc.author) ?? userId(req.user)
  const notified = new Set<string>([String(author)])
  const rows: { recipient: number; type: 'mention' | 'reply' }[] = []
  const push = (recipient: number, type: 'mention' | 'reply') => {
    if (notified.has(String(recipient))) return
    notified.add(String(recipient))
    rows.push({ recipient, type })
  }

  const parentId = relId(doc.parent)
  let parentAuthor: null | number = null
  if (parentId !== null) {
    const parent = await req.payload.findByID({
      collection: 'comments',
      id: parentId,
      depth: 0,
      overrideAccess: true,
      select: { author: true },
      req,
      disableErrors: true,
    })
    parentAuthor = (relId(parent?.author) as null | number) ?? null
  }

  if (operation === 'create') {
    if (parentAuthor !== null) push(parentAuthor, 'reply')
    for (const id of idsOf(doc.mentions)) push(id, 'mention')
  } else {
    // Already told about this comment: earlier mentions and the replied-to author.
    for (const id of idsOf(previousDoc?.mentions)) notified.add(String(id))
    if (parentAuthor !== null) notified.add(String(parentAuthor))
    for (const id of idsOf(doc.mentions)) push(id, 'mention')
  }

  for (const { recipient, type } of rows) {
    await req.payload.create({
      collection: 'notifications',
      data: {
        recipient,
        type,
        data: {
          by: author,
          commentId: doc.id,
          parentId,
          projectId: relId(doc.project),
          taskId: relId(doc.task),
        },
      },
      overrideAccess: true,
      depth: 0,
      req,
    })
  }
  return doc
}
