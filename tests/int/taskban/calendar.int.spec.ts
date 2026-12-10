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

describe('calendar events access', () => {
  let payload: Payload
  let owner: User
  let creator: User
  let other: User
  let project: Project
  const mobiles = ['+989360000001', '+989360000002', '+989360000003']
  const asU = (u: User) => ({ overrideAccess: false as const, user: { ...u, collection: 'users' as const } })
  const clean = async () => {
    await payload.delete({ collection: 'calendar-events', overrideAccess: true, where: { title: { like: 'cal-test' } } })
    await payload.delete({ collection: 'projects', overrideAccess: true, where: { name: { equals: 'cal-test' } } })
    await payload.delete({ collection: 'workspaces', overrideAccess: true, where: { name: { equals: 'cal-test' } } })
    await payload.delete({ collection: 'users', overrideAccess: true, where: { mobile: { in: mobiles } } })
  }

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await clean()
    ;[owner, creator, other] = (await Promise.all(
      mobiles.map((mobile) =>
        payload.create({ collection: 'users', data: { mobile, name: mobile } as User, overrideAccess: true }),
      ),
    )) as [User, User, User]
    const workspace = await payload.create({
      collection: 'workspaces',
      data: { name: 'cal-test', owner: owner.id } as never,
      overrideAccess: true,
    })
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
        collection: 'calendar-events',
        data: { kind: 'event', project: project.id, start: new Date().toISOString(), title: 'cal-test' },
        ...asU(creator),
      })
    const first = await make()
    const edited = await payload.update({
      collection: 'calendar-events',
      data: { description: 'agenda' },
      id: first.id,
      ...asU(other),
    })
    expect(edited.description).toBe('agenda')
    await expect(
      payload.delete({ collection: 'calendar-events', id: first.id, ...asU(other) }),
    ).rejects.toThrow()
    await payload.delete({ collection: 'calendar-events', id: first.id, ...asU(creator) })
    const second = await make()
    await payload.delete({ collection: 'calendar-events', id: second.id, ...asU(owner) })
  })
})
