import type { Access, PayloadRequest, Where } from 'payload'

import { canUseApp } from './projectAccess'
import { isPanelUser, userId, relId } from './roles'

type SharedCollection = 'mindmaps' | 'notes' | 'whiteboards'

/** Ids of docs shared with the current member with the given permission(s). */
const sharedIds = async (
  req: PayloadRequest,
  collection: SharedCollection,
  permissions: Array<'view' | 'edit'>,
): Promise<Array<number | string>> => {
  const uid = userId(req.user)
  if (!uid) return []
  const { docs } = await req.payload.find({
    collection,
    where: { 'shares.user': { equals: uid } },
    overrideAccess: true,
    pagination: false,
    depth: 0,
    select: { shares: true },
    req,
  })
  return docs
    .filter((doc) =>
      (doc.shares ?? []).some(
        (s) =>
          String(relId(s.user)) === String(uid) &&
          permissions.includes((s.permission ?? 'view') as 'view' | 'edit'),
      ),
    )
    .map((doc) => doc.id)
}

const ownerOr = (uid: number | string, ids: Array<number | string>): Where =>
  ids.length
    ? { or: [{ owner: { equals: uid } }, { id: { in: ids } }] }
    : { owner: { equals: uid } }

export const sharedRead =
  (collection: SharedCollection): Access =>
  async ({ req }) => {
    if (isPanelUser(req.user)) return true
    const uid = userId(req.user)
    if (!uid) return false
    return ownerOr(uid, await sharedIds(req, collection, ['view', 'edit']))
  }

export const sharedUpdate =
  (collection: SharedCollection): Access =>
  async ({ req }) => {
    if (isPanelUser(req.user)) return true
    const uid = userId(req.user)
    if (!uid) return false
    return ownerOr(uid, await sharedIds(req, collection, ['edit']))
  }

export const ownerOnly: Access = ({ req }) => {
  if (isPanelUser(req.user)) return true
  const uid = userId(req.user)
  return uid ? { owner: { equals: uid } } : false
}

/** Notes, mind maps and whiteboards are personal: any active user has their own, in no workspace. */
export const userCreate: Access = ({ req }) => canUseApp(req)
