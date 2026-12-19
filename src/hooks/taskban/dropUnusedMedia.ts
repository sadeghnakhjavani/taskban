import type { PayloadRequest } from 'payload'

import { mindmapsUsing } from '@/access/taskban/mediaAccess'
import { relId } from '@/access/taskban/roles'

/**
 * Removes files from the media library once nothing uses them. Fails closed: a file stays unless it
 * is a private upload by a TaskBan user and no task (attachment or cover), comment, note, mind map,
 * avatar or workspace logo points at it. Files from the admin panel (no uploader) are never removed
 * here. A missing file never undoes the change that dropped it.
 */
export const dropUnusedMedia = async (req: PayloadRequest, ids: (number | string)[]) => {
  for (const id of new Set(ids.map(String))) {
    const { docs } = await req.payload.find({
      collection: 'media',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
      select: { filename: true, scope: true, uploadedBy: true },
      where: { id: { equals: id } },
    })
    const media = docs[0]
    if (!media || (media.scope ?? 'private') !== 'private' || relId(media.uploadedBy) === null) continue
    const sys = { overrideAccess: true, req } as const
    const used = await Promise.all([
      req.payload.count({
        collection: 'tasks',
        ...sys,
        where: { or: [{ attachments: { in: [id] } }, { cover: { equals: id } }] },
      }),
      req.payload.count({ collection: 'comments', ...sys, where: { attachments: { in: [id] } } }),
      req.payload.count({ collection: 'notes', ...sys, where: { 'images.image': { equals: id } } }),
      req.payload.count({ collection: 'users', ...sys, where: { avatar: { equals: id } } }),
      req.payload.count({ collection: 'projects', ...sys, where: { avatar: { equals: id } } }),
      req.payload.count({ collection: 'workspaces', ...sys, where: { logo: { equals: id } } }),
    ])
    if (used.some((r) => r.totalDocs > 0)) continue
    if ((await mindmapsUsing(req, media.filename)).length) continue
    try {
      await req.payload.delete({ collection: 'media', id: media.id, overrideAccess: true, req })
    } catch (err) {
      req.payload.logger.warn({ err, id, msg: 'Could not delete an unused attachment' })
    }
  }
}
