import { APIError, type CollectionBeforeChangeHook } from 'payload'

import { isPanelUser, relId, userId, sameId } from '@/access/taskban/roles'
import { colleagueIds, projectRole } from '@/access/taskban/projectAccess'

/**
 * Notes / mindmaps (personal, outside any workspace): owner is the creator (immutable); only the owner changes `shares`;
 * an optional `project` must be one the owner belongs to.
 */
export const ownedShares: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  const uid = userId(req.user)
  if (operation === 'create') {
    if (uid) data.owner = uid
  } else if (originalDoc) {
    data.owner = originalDoc.owner
    const isOwner = isPanelUser(req.user) || sameId(originalDoc.owner, uid)
    if (!isOwner) {
      data.shares = originalDoc.shares
      data.project = originalDoc.project
    }
  }
  // Newly shared people must be ones you already work with (no reaching strangers by id).
  const before = new Set(
    ((originalDoc?.shares ?? []) as Array<{ user?: unknown }>).map((s) => String(relId(s.user))),
  )
  const added = Array.isArray(data.shares)
    ? (data.shares as Array<{ user?: unknown }>).map((s) => String(relId(s?.user))).filter((id) => !before.has(id))
    : []
  if (uid && !isPanelUser(req.user) && added.length) {
    const allowed = new Set(await colleagueIds(req))
    if (added.some((id) => !allowed.has(id)))
      throw new APIError('You can share only with people you work with.', 403)
  }
  if (data.project && uid && operation === 'create' && !(await projectRole(req, data.project))) {
    throw new APIError('You are not a member of this project.', 403)
  }
  return data
}

/** Optimistic locking: client sends the `version` it edited; mismatch → 409. */
export const optimisticVersion: CollectionBeforeChangeHook = ({ data, operation, originalDoc }) => {
  if (operation === 'create') {
    data.version = 1
    return data
  }
  const current = originalDoc?.version ?? 1
  if (data.version !== undefined && data.version !== null && Number(data.version) !== current) {
    throw new APIError('This mindmap was changed by someone else. Reload and try again.', 409)
  }
  data.version = current + 1
  return data
}
