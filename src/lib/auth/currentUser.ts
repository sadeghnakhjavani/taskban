import configPromise from '@payload-config'
import { headers } from 'next/headers'
import { connection } from 'next/server'
import { getPayload } from 'payload'

import type { User } from '@/payload-types'

/**
 * The signed-in TaskBan user (`users`, OTP) for this request, or null. A panel admin's session
 * never counts here: admins and users are separate identities.
 */
export const getCurrentUser = async (): Promise<User | null> => {
  const requestHeaders = await headers()
  // Request time, not prerender: the session check reads the clock.
  await connection()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers: requestHeaders })
  return user?.collection === 'users' ? (user as User) : null
}
