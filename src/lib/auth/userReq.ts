import configPromise from '@payload-config'
import { createLocalReq, getPayload, type PayloadRequest } from 'payload'

import type { User } from '@/payload-types'

/** A Local API request acting as this signed-in user (for access helpers that take a `req`). */
export const userReq = async (user: User): Promise<PayloadRequest> => {
  const payload = await getPayload({ config: configPromise })
  return createLocalReq({ user: { ...user, collection: 'users' } as PayloadRequest['user'] & object }, payload)
}
