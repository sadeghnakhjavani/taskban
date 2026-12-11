'use server'

import configPromise from '@payload-config'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { revokeOtherSessions, revokeUserSession } from '@/lib/auth/userSession'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { userReq } from '@/lib/auth/userReq'
import { getI18n } from '@/lib/i18n/server'

type Result = { error?: string; ok?: boolean }

/** `avatar`: a media id (uploaded by the form), null to remove it, undefined to leave it. */
type ProfileForm = { avatar?: null | number; birthDate: null | string; email: string; name: string }

const done = (): Result => {
  revalidatePath('/', 'layout')
  return { ok: true }
}

const sid = (user: object) => (user as { _sid?: string })._sid ?? ''

export async function saveProfile(form: ProfileForm): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const name = String(form.name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 100) return { error: t('me.name.invalid') }
  const email = String(form.email ?? '').trim()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: t('me.email.invalid') }
  // A birth date is a Tehran day (`birthdayOf`); noon UTC is the same day there.
  const day = form.birthDate
  if (day !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day))))
    return { error: t('me.birthDate.invalid') }
  const avatar =
    form.avatar === null || Number.isInteger(form.avatar) ? { avatar: form.avatar } : {}

  const payload = await getPayload({ config: configPromise })
  try {
    await payload.update({
      collection: 'users',
      id: user.id,
      data: {
        birthDate: day ? `${day}T12:00:00.000Z` : null,
        email: email || null,
        name,
        ...avatar,
      },
      overrideAccess: false,
      user,
      context: { skipActivity: true },
    })
  } catch {
    return { error: t('common.error') }
  }
  return done()
}

/** Signs one other device out. */
export async function endSession(sessionId: string): Promise<Result> {
  const user = await getCurrentUser()
  if (!user || typeof sessionId !== 'string' || sessionId === sid(user))
    return { error: 'Unauthorized' }
  await revokeUserSession(await userReq(user), user.id, sessionId)
  return done()
}

export async function endOtherSessions(): Promise<Result> {
  const user = await getCurrentUser()
  if (!user || !sid(user)) return { error: 'Unauthorized' }
  await revokeOtherSessions(await userReq(user), user.id, sid(user))
  return done()
}

/** Stops push notifications to one registered device (collection access: only your own). */
export async function removeDevice(id: number): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  try {
    await payload.delete({ collection: 'device-tokens', id, overrideAccess: false, user })
  } catch {
    return { error: t('common.error') }
  }
  return done()
}
