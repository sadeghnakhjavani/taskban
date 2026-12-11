import type { Payload, Where } from 'payload'

import type { User } from '@/payload-types'

/** Days a trashed mind map or whiteboard waits before it is deleted for good (as for projects). */
export const PERSONAL_TRASH_DAYS = 30

export type PersonalKind = 'meetings' | 'mindmaps' | 'whiteboards'

const DAY = 24 * 60 * 60 * 1000

/** Deletes the user's mind maps or whiteboards that have been in the trash longer than the limit. */
export const purgeOldPersonalTrash = async (payload: Payload, user: User, collection: Exclude<PersonalKind, 'meetings'>) => {
  const cutoff = new Date(Date.now() - PERSONAL_TRASH_DAYS * DAY).toISOString()
  await payload
    .delete({
      collection,
      overrideAccess: true,
      where: { and: [{ owner: { equals: user.id } }, { trashedAt: { less_than: cutoff } }] },
    })
    .catch(() => null)
}

/** Deletes a workspace's meetings that have been in the trash longer than the limit. */
export const purgeOldMeetingTrash = async (payload: Payload, workspaceId: number) => {
  const cutoff = new Date(Date.now() - PERSONAL_TRASH_DAYS * DAY).toISOString()
  await payload
    .delete({
      collection: 'meetings',
      overrideAccess: true,
      where: { and: [{ workspace: { equals: workspaceId } }, { trashedAt: { less_than: cutoff } }] },
    })
    .catch(() => null)
}

/** Whole days a trashed item has left before it is purged. */
export const daysLeft = (trashedAt: string) =>
  Math.max(0, Math.ceil(PERSONAL_TRASH_DAYS - (Date.now() - new Date(trashedAt).getTime()) / DAY))

export type CalendarPrefs = { googleOn: Record<string, boolean>; hiddenCals: string[] }

/** What the user's account remembers of «تقویم من»; anything malformed is dropped. */
export const cleanCalendarPrefs = (value: unknown): CalendarPrefs => {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const hiddenCals = Array.isArray(raw.hiddenCals)
    ? [...new Set(raw.hiddenCals.filter((k): k is string => typeof k === 'string' && k.length <= 64))].slice(0, 500)
    : []
  const googleOn: Record<string, boolean> = {}
  if (raw.googleOn && typeof raw.googleOn === 'object')
    for (const [key, on] of Object.entries(raw.googleOn as Record<string, unknown>).slice(0, 200))
      if (key.length <= 256 && typeof on === 'boolean') googleOn[key] = on
  return { googleOn, hiddenCals }
}

export type ListSort = 'created' | 'title' | 'updated'
export type ListScope = 'all' | 'mine' | 'shared'
export type ListParams = { q: string; scope: ListScope; sort: ListSort; trash: boolean }

/** The list page's address (`?q=&sort=&scope=&view=trash`) as checked values. */
export const parseListParams = (sp: { q?: string; scope?: string; sort?: string; view?: string }): ListParams => ({
  q: (sp.q ?? '').trim().slice(0, 100),
  scope: sp.scope === 'mine' || sp.scope === 'shared' ? sp.scope : 'all',
  sort: sp.sort === 'created' || sp.sort === 'title' ? sp.sort : 'updated',
  trash: sp.view === 'trash',
})

export const SORT_FIELD: Record<ListSort, string> = { created: '-createdAt', title: 'title', updated: '-updatedAt' }

/** The query for a list page: live or trashed, searched, and mine or shared. */
export const listWhere = (userId: number, p: ListParams): Where => ({
  and: [
    { trashedAt: { exists: p.trash } },
    ...(p.q ? [{ title: { like: p.q } }] : []),
    ...(p.scope === 'mine' ? [{ owner: { equals: userId } }] : []),
    ...(p.scope === 'shared' ? [{ owner: { not_equals: userId } }] : []),
  ],
})
