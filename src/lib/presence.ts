import type { Payload } from 'payload'

import { ONLINE_WINDOW_MS } from './presenceTimes'

/**
 * Writes only `lastSeenAt`, straight to the database: a heartbeat must not run the user's hooks or
 * rewrite their sessions (which a concurrent sign-in or sign-out could be changing).
 */
export const setLastSeen = (payload: Payload, userId: number, at: Date | null) =>
  payload.db.updateOne({
    collection: 'users',
    data: { lastSeenAt: at?.toISOString() ?? null },
    id: userId,
    returning: false,
  })

/** Which of these users have the app open now. */
export const onlineIds = async (payload: Payload, userIds: number[]) => {
  if (!userIds.length) return new Set<number>()
  const { docs } = await payload.find({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: {},
    where: {
      and: [{ id: { in: userIds } }, { lastSeenAt: { greater_than: new Date(Date.now() - ONLINE_WINDOW_MS).toISOString() } }],
    },
  })
  return new Set(docs.map((u) => u.id))
}
