import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { relId } from '@/access/taskban/roles'
import type { Meeting, User } from '@/payload-types'

import type { MeetingRow } from './meetingTypes'
import { ensureDueSeries } from '@/lib/series'

export * from './meetingTypes'

export const toMeetingRow = (m: Meeting): MeetingRow => ({
  actionItems: (m.actionItems ?? []).map((item) => ({
    assignee: relId(item.assignee) as null | number,
    done: Boolean(item.done),
    dueDate: item.dueDate ?? null,
    id: item.id ?? null,
    task: relId(item.task) as null | number,
    text: item.text,
  })),
  agenda: m.agenda ?? '',
  attendees: (m.attendees ?? []).map((a) => ({ present: Boolean(a.present), user: Number(relId(a.user)) })),
  createdBy: relId(m.createdBy) as null | number,
  end: m.end ?? null,
  guests: (m.guests ?? []).map((g) => g.name),
  id: m.id,
  location: m.location ?? '',
  minutes: m.minutes ?? '',
  project: relId(m.project) as null | number,
  series: relId(m.series) as null | number,
  start: m.start,
  title: m.title,
  trashedAt: m.trashedAt ?? null,
  workspace: Number(relId(m.workspace)),
})

/** The meetings the user may see, in some workspaces (all of theirs without `workspaces`). */
export const loadMeetings = async (
  user: User,
  opts: { from?: string; to?: string; trashed?: boolean; workspaces?: number[] } = {},
): Promise<MeetingRow[]> => {
  const payload = await getPayload({ config: configPromise })
  await ensureDueSeries(payload)
  const and: Where[] = [
    { trashedAt: { exists: Boolean(opts.trashed) } },
    ...(opts.workspaces ? [{ workspace: { in: opts.workspaces } }] : []),
    ...(opts.from ? [{ start: { greater_than_equal: opts.from } }] : []),
    ...(opts.to ? [{ start: { less_than: opts.to } }] : []),
  ]
  const { docs } = await payload.find({
    collection: 'meetings',
    depth: 0,
    limit: 500,
    overrideAccess: false,
    pagination: false,
    sort: '-start',
    user,
    where: and.length ? { and } : undefined,
  })
  return docs.map(toMeetingRow)
}
