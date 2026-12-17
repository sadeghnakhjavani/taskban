'use server'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { getCurrentUser } from '@/lib/auth/currentUser'
import { expandReminder, reminderItem } from '@/lib/reminders'

import { loadMeeting } from './meetingView'

/** A meeting for the overlay, read as the signed-in user (null when they cannot see it). */
export async function meetingView(id: number) {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(id)) return null
  return loadMeeting(user, id)
}

/** One of my reminders for the overlay; `at` picks the occurrence of a repeating one. */
export async function reminderView(id: number, at: null | string) {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(id)) return null
  const payload = await getPayload({ config: configPromise })
  const doc = await payload
    .findByID({ collection: 'project-reminders', depth: 0, id, overrideAccess: false, user })
    .catch(() => null)
  if (!doc) return null
  const item = reminderItem(doc)
  const from = at ? Date.parse(at) : NaN
  return Number.isNaN(from) ? item : (expandReminder(item, from, from + 1)[0] ?? item)
}
