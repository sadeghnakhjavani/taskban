// @vitest-environment node
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { birthdayOf, dueOn, eventDays, isBirthday, monthGrid } from '@/lib/calendar'
import type { Project, User } from '@/payload-types'
import config from '@/payload.config'

describe('calendar days', () => {
  it('covers whole Saturday weeks of a Jalali month', () => {
    const days = monthGrid(1405, 9, 'fa')
    expect(days.length % 7).toBe(0)
    expect(days[0]!.getDay()).toBe(6)
    expect(days.length).toBeGreaterThanOrEqual(30)
  })

  it('lists every day an event covers, and one without a later end', () => {
    const start = new Date(2026, 11, 10, 12).toISOString()
    expect(eventDays(start)).toHaveLength(1)
    expect(eventDays(start, new Date(2026, 11, 12, 9).toISOString())).toHaveLength(3)
  })

  it('matches birthdays by Jalali day in Persian, a missing 30 Esfand on the 29th', () => {
    const born = { ...birthdayOf('2025-03-20T12:00:00.000Z'), id: 1, name: 'x' } // 30 Esfand 1403
    expect(born.fa).toEqual({ d: 30, m: 12 })
    expect(isBirthday(new Date(2027, 2, 20), born, 'fa')).toBe(true) // 29 Esfand 1405
    expect(isBirthday(new Date(2026, 2, 20), born, 'en')).toBe(true)
  })

  it('keeps the time of day of a dropped card', () => {
    const day = new Date(2026, 11, 20)
    expect(new Date(dueOn(day, new Date(2026, 11, 1, 15, 30).toISOString())).getHours()).toBe(15)
    expect(new Date(dueOn(day, null)).getHours()).toBe(8)
  })
})

describe('project reminders and meetings access', () => {
  let payload: Payload
  let owner: User
  let creator: User
  let other: User
  let project: Project
  let outsider: User
  let workspaceId: number
  const mobiles = ['+989360000001', '+989360000002', '+989360000003', '+989360000004']
  const asU = (u: User) => ({ overrideAccess: false as const, user: { ...u, collection: 'users' as const } })
  const clean = async () => {
    await payload.delete({ collection: 'project-reminders', overrideAccess: true, where: { title: { like: 'cal-test' } } })
    await payload.delete({ collection: 'meetings', overrideAccess: true, where: { title: { like: 'cal-test' } } })
    await payload.delete({ collection: 'notifications', overrideAccess: true, where: { type: { equals: 'reminder' } } })
    await payload.delete({ collection: 'projects', overrideAccess: true, where: { name: { equals: 'cal-test' } } })
    await payload.delete({ collection: 'workspaces', overrideAccess: true, where: { name: { equals: 'cal-test' } } })
    await payload.delete({ collection: 'users', overrideAccess: true, where: { mobile: { in: mobiles } } })
  }

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await clean()
      ;[owner, creator, other, outsider] = (await Promise.all(
      mobiles.map((mobile) =>
        payload.create({ collection: 'users', data: { mobile, name: mobile } as User, overrideAccess: true }),
      ),
    )) as [User, User, User, User]
    const workspace = await payload.create({
      collection: 'workspaces',
      data: { name: 'cal-test', owner: owner.id } as never,
      overrideAccess: true,
    })
    workspaceId = workspace.id
    // Only people already in the workspace can be listed on a project.
    await payload.update({
      collection: 'workspaces',
      data: { members: [creator, other].map((u) => ({ role: 'workspace_member', user: u.id })) } as never,
      id: workspace.id,
      overrideAccess: true,
    })
    project = await payload.create({
      collection: 'projects',
      data: {
        members: [creator, other].map((u) => ({ role: 'project_member', user: u.id })),
        name: 'cal-test',
        workspace: workspace.id,
      } as never,
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await clean()
    await payload.destroy?.()
  })

  it('lets every member edit, but only the creator and admins delete', async () => {
    const make = () =>
      payload.create({
        collection: 'project-reminders',
        data: { kind: 'reminder', project: project.id, start: new Date().toISOString(), title: 'cal-test' },
        ...asU(creator),
      })
    const first = await make()
    const edited = await payload.update({
      collection: 'project-reminders',
      data: { description: 'agenda' },
      id: first.id,
      ...asU(other),
    })
    expect(edited.description).toBe('agenda')
    await expect(
      payload.delete({ collection: 'project-reminders', id: first.id, ...asU(other) }),
    ).rejects.toThrow()
    await payload.delete({ collection: 'project-reminders', id: first.id, ...asU(creator) })
    const second = await make()
    await payload.delete({ collection: 'project-reminders', id: second.id, ...asU(owner) })
  })

  it('keeps mentions to project people and notifies them once', async () => {
    const reminder = await payload.create({
      collection: 'project-reminders',
      data: {
        kind: 'reminder',
        mentions: [other.id, outsider.id, creator.id],
        project: project.id,
        start: new Date().toISOString(),
        title: 'cal-test mention',
      },
      ...asU(creator),
    })
    expect(reminder.mentions?.map((m) => (typeof m === 'object' ? m.id : m)).sort()).toEqual(
      [creator.id, other.id].sort(),
    )
    await payload.update({ collection: 'project-reminders', data: { title: 'cal-test mention 2' }, id: reminder.id, ...asU(other) })
    const notes = await payload.find({
      collection: 'notifications',
      overrideAccess: true,
      where: { type: { equals: 'reminder' } },
    })
    // Only `other`: the author is never notified, the outsider was dropped, an edit re-notifies nobody.
    expect(notes.docs.map((n) => (typeof n.recipient === 'object' ? n.recipient.id : n.recipient))).toEqual([other.id])
  })

  it('shows a meeting to its creator, attendees and the owner only', async () => {
    const meeting = await payload.create({
      collection: 'meetings',
      data: {
        attendees: [{ user: outsider.id }],
        start: new Date().toISOString(),
        title: 'cal-test meeting',
        workspace: workspaceId,
      },
      ...asU(creator),
    })
    // The creator attends; someone outside the workspace is dropped.
    expect(meeting.attendees?.map((a) => (typeof a.user === 'object' ? a.user.id : a.user))).toEqual([creator.id])
    const sees = async (u: User) =>
      (await payload.find({ collection: 'meetings', where: { id: { equals: meeting.id } }, ...asU(u) })).totalDocs
    expect(await sees(creator)).toBe(1)
    expect(await sees(owner)).toBe(1)
    expect(await sees(other)).toBe(0)
    await payload.update({
      collection: 'meetings',
      data: { attendees: [{ user: creator.id }, { user: other.id }], minutes: 'done' },
      id: meeting.id,
      ...asU(creator),
    })
    expect(await sees(other)).toBe(1)
    // The public link's token is set only by the share action, never through the API.
    const tried = await payload.update({
      collection: 'meetings',
      data: { shareToken: 'cal-test-token-0000000' } as never,
      id: meeting.id,
      ...asU(creator),
    })
    expect(tried.shareToken ?? null).toBeNull()
    await expect(payload.delete({ collection: 'meetings', id: meeting.id, ...asU(other) })).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'meetings',
        data: { start: new Date().toISOString(), title: 'cal-test x', workspace: workspaceId },
        ...asU(outsider),
      }),
    ).rejects.toThrow()
    await payload.delete({ collection: 'meetings', id: meeting.id, ...asU(owner) })
  })

  it('moves reminders and meetings, leaving behind what does not belong there', async () => {
    const second = await payload.create({
      collection: 'workspaces',
      data: { name: 'cal-test', owner: creator.id } as never,
      overrideAccess: true,
    })
    const target = await payload.create({
      collection: 'projects',
      data: { members: [{ role: 'project_member', user: creator.id }], name: 'cal-test', workspace: second.id } as never,
      overrideAccess: true,
    })
    const id = (v: unknown) => (typeof v === 'object' && v ? (v as { id: number }).id : v)

    const reminder = await payload.create({
      collection: 'project-reminders',
      data: { kind: 'reminder', mentions: [other.id], project: project.id, start: new Date().toISOString(), title: 'cal-test move' },
      ...asU(creator),
    })
    const move = (u: User) =>
      payload.update({ collection: 'project-reminders', data: { project: target.id }, id: reminder.id, ...asU(u) })
    await expect(move(other)).rejects.toThrow()
    const moved = await move(creator)
    expect(id(moved.project)).toBe(target.id)
    expect(moved.mentions).toEqual([])

    const meeting = await payload.create({
      collection: 'meetings',
      data: {
        attendees: [{ user: other.id }],
        project: project.id,
        start: new Date().toISOString(),
        title: 'cal-test move meeting',
        workspace: workspaceId,
      },
      ...asU(creator),
    })
    const moveMeeting = (u: User) =>
      payload.update({ collection: 'meetings', data: { workspace: second.id }, id: meeting.id, ...asU(u) })
    // An attendee may edit, not move; the old owner may not move it into a workspace they are not in.
    await expect(moveMeeting(other)).rejects.toThrow()
    await expect(moveMeeting(owner)).rejects.toThrow()
    const after = await moveMeeting(creator)
    expect(id(after.workspace)).toBe(second.id)
    expect(after.project ?? null).toBeNull()
    expect(after.attendees?.map((a) => id(a.user))).toEqual([creator.id])
  })
})
