import type { PayloadRequest } from 'payload'

/**
 * Removes files from the media library once nothing uses them: no task or comment attachment,
 * no user or project avatar. A missing file never undoes the change that dropped it.
 */
export const dropUnusedMedia = async (req: PayloadRequest, ids: (number | string)[]) => {
  for (const id of new Set(ids)) {
    const used = await Promise.all([
      req.payload.count({ collection: 'tasks', overrideAccess: true, req, where: { attachments: { in: [id] } } }),
      req.payload.count({ collection: 'comments', overrideAccess: true, req, where: { attachments: { in: [id] } } }),
      req.payload.count({ collection: 'users', overrideAccess: true, req, where: { avatar: { equals: id } } }),
      req.payload.count({ collection: 'projects', overrideAccess: true, req, where: { avatar: { equals: id } } }),
    ])
    if (used.some((r) => r.totalDocs > 0)) continue
    try {
      await req.payload.delete({ collection: 'media', id, overrideAccess: true, req })
    } catch (err) {
      req.payload.logger.warn({ err, id, msg: 'Could not delete an unused attachment' })
    }
  }
}
