'use server'

import configPromise from '@payload-config'
import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { workspaceRoleOf } from '@/lib/workspace'

type ShareResult = { error?: string; token?: null | string }

/**
 * Turns a meeting's public link on (a new random token), off, or replaces it (the old link stops
 * working). Only the meeting's creator and the workspace owner may.
 */
export async function setMeetingShare(id: number, action: 'off' | 'on' | 'renew'): Promise<ShareResult> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(id)) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  const meeting = await payload
    .findByID({ collection: 'meetings', depth: 0, id, overrideAccess: false, user })
    .catch(() => null)
  if (!meeting) return { error: t('common.error') }
  const mayShare =
    Number(relId(meeting.createdBy)) === user.id || (await workspaceRoleOf(user, meeting.workspace)) === 'owner'
  if (!mayShare) return { error: t('meetings.share.notAllowed') }

  const token = action === 'off' ? null : action === 'on' && meeting.shareToken ? meeting.shareToken : randomBytes(18).toString('base64url')
  await payload.update({ collection: 'meetings', data: { shareToken: token }, depth: 0, id, overrideAccess: true })
  revalidatePath(`/meetings/${id}`)
  return { token }
}
