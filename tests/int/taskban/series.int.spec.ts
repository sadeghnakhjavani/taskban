// @vitest-environment node
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { expandReminder, reminderItem } from '@/lib/reminders'
import { advanceSeries, ensureDueSeries, taskTemplate } from '@/lib/series'
import config from '@/payload.config'
import type { Meeting, Project, Series, Task, User } from '@/payload-types'

const DAY = 86_400_000
const tehran = (iso: string) => new Date(`${iso}+03:30`).toISOString()

describe('repeating tasks, meetings and reminders', () => {
  let payload: Payload
  let owner: User
  let creator: User
  let approver: User
  let project: Project
  let workspaceId: number
  const mobiles = ['+989370000001', '+989370000002', '+989370000003']
  const asU = (u: User) => ({ depth: 0, overrideAccess: false as const, user: { ...u, collection: 'users' as const } })
  const clean = async () => {
    await payload.delete({ collection: 'tasks', overrideAccess: true, where: { title: { like: 'series-test' } } })
    await payload.delete({ collection: 'meetings', overrideAccess: true, where: { title: { like: 'series-test' } } })
    await payload.delete({ collection: 'project-reminders', overrideAccess: true, where: { title: { like: 'series-test' } } })
    await payload.delete({ collection: 'series', overrideAccess: true, where: { id: { exists: true } } })
    await payload.delete({ collection: 'projects', overrideAccess: true, where: { name: { equals: 'series-test' } } })
    await payload.delete({ collection: 'workspaces', overrideAccess: true, where: { name: { equals: 'series-test' } } })
    await payload.delete({ collection: 'users', overrideAccess: true, where: { mobile: { in: mobiles } } })
  }
  const tasksOf = async (seriesId: number) =>
    (
      await payload.find({
        collection: 'tasks',
        depth: 0,
        overrideAccess: true,
        pagination: false,
        sort: 'occurrenceAt',
        where: { series: { equals: seriesId } },
      })
    ).docs
  /** A weekly "backup check" series whose first occurrence is `first`, approved by `approver`. */
  const backupSeries = async (first: string) => {
    const task = await payload.create({
      collection: 'tasks',
      data: { approvers: [approver.id], assignees: [approver.id], dueDate: first, project: project.id, title: 'series-test backup' } as Task,
      ...asU(creator),
    })
    const series = await payload.create({
      collection: 'series',
      depth: 0,
      overrideAccess: true,
      data: {
        active: true,
        anchor: first,
        createdBy: creator.id,
        kind: 'task',
        project: project.id,
        recurrence: { calendar: 'jalali', freq: 'weekly', interval: 1 },
        template: taskTemplate(task),
        workspace: workspaceId,
      },
    })
    await payload.update({ collection: 'tasks', id: task.id, data: { occurrenceAt: first, series: series.id }, overrideAccess: true })
    return series
  }

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await clean()
    ;[owner, creator, approver] = (await Promise.all(
      mobiles.map((mobile) => payload.create({ collection: 'users', data: { mobile, name: mobile } as User, overrideAccess: true })),
    )) as [User, User, User]
    const workspace = await payload.create({ collection: 'workspaces', data: { name: 'series-test', owner: owner.id } as never, overrideAccess: true })
    workspaceId = workspace.id
    await payload.update({
      collection: 'workspaces',
      data: { members: [creator, approver].map((u) => ({ role: 'workspace_member', user: u.id })) } as never,
      id: workspace.id,
      overrideAccess: true,
    })
    project = await payload.create({
      collection: 'projects',
      data: {
        members: [creator, approver].map((u) => ({ role: 'project_member', user: u.id })),
        name: 'series-test',
        workspace: workspace.id,
      } as never,
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await clean()
    await payload.destroy?.()
  })

  it('creates the next task when one is approved, each approved on its own', async () => {
    const first = new Date(Math.floor(Date.now() / 60_000) * 60_000 + 2 * DAY).toISOString()
    const series = await backupSeries(first)
    expect(await advanceSeries({ payload }, series.id)).toBe(0) // not due, not approved
    const [one] = await tasksOf(series.id)
    await payload.update({ collection: 'tasks', id: one!.id, data: { status: 'done' }, ...asU(approver) })
    await payload.update({ collection: 'tasks', id: one!.id, data: { approvals: [approver.id] }, ...asU(approver) })

    const all = await tasksOf(series.id)
    expect(all).toHaveLength(2)
    const two = all[1]!
    expect(Date.parse(two.dueDate!) - Date.parse(first)).toBe(7 * DAY)
    expect(two.status).toBe('todo')
    expect(two.approved).toBe(false)
    expect(two.approvers).toEqual([approver.id])
    expect(two.createdBy).toBe(creator.id) // the series' creator, not the approver
  })

  it('leaves a missed one overdue and still creates the next, once', async () => {
    const first = new Date(Date.now() - 3 * DAY).toISOString()
    const series = await backupSeries(first)
    await payload.update({ collection: 'series', id: series.id, data: { nextAt: first }, overrideAccess: true })
    await Promise.all([ensureDueSeries(payload, { force: true }), advanceSeries({ payload }, series.id)])
    const all = await tasksOf(series.id)
    expect(all).toHaveLength(2)
    expect(all[0]!.status).toBe('todo') // still open, overdue
    expect(Date.parse(all[1]!.dueDate!)).toBeGreaterThan(Date.now())
    const fresh = (await payload.findByID({ collection: 'series', id: series.id, overrideAccess: true })) as Series
    expect(fresh.nextAt).toBe(all[1]!.dueDate)
  })

  it('never makes a deleted occurrence again', async () => {
    const first = new Date(Date.now() - 10 * DAY).toISOString()
    const series = await backupSeries(first)
    await advanceSeries({ payload }, series.id) // -3 days and +4 days
    let all = await tasksOf(series.id)
    expect(all).toHaveLength(3)
    await payload.delete({ collection: 'tasks', id: all[1]!.id, overrideAccess: true })
    const fresh = (await payload.findByID({ collection: 'series', id: series.id, overrideAccess: true })) as Series
    expect(fresh.exceptions).toEqual([all[1]!.occurrenceAt])
    await advanceSeries({ payload }, series.id, { now: Date.now() })
    all = await tasksOf(series.id)
    expect(all).toHaveLength(2)
  })

  it('keeps one upcoming weekly meeting with the template, never its minutes or link', async () => {
    const start = new Date(Date.now() - 6 * DAY)
    const meeting = await payload.create({
      collection: 'meetings',
      data: {
        actionItems: [{ text: 'Follow up' }],
        agenda: 'Content plan',
        attendees: [{ user: approver.id }],
        end: new Date(start.getTime() + 3_600_000).toISOString(),
        minutes: 'Decided things',
        start: start.toISOString(),
        title: 'series-test council',
        workspace: workspaceId,
      } as Meeting,
      ...asU(creator),
    })
    const series = await payload.create({
      collection: 'series',
      depth: 0,
      overrideAccess: true,
      data: {
        active: true,
        anchor: meeting.start,
        createdBy: creator.id,
        kind: 'meeting',
        recurrence: { calendar: 'jalali', freq: 'weekly', interval: 1 },
        template: { agenda: 'Content plan', attendees: [creator.id, approver.id], durationMin: 60, title: 'series-test council' },
        workspace: workspaceId,
      },
    })
    await payload.update({ collection: 'meetings', id: meeting.id, data: { occurrenceAt: meeting.start, series: series.id }, overrideAccess: true })
    await advanceSeries({ payload }, series.id)
    await advanceSeries({ payload }, series.id)
    const { docs } = await payload.find({ collection: 'meetings', depth: 0, overrideAccess: true, sort: 'start', where: { series: { equals: series.id } } })
    expect(docs).toHaveLength(2)
    const next = docs[1]!
    expect(Date.parse(next.start) - start.getTime()).toBe(7 * DAY)
    expect(next.agenda).toBe('Content plan')
    expect(next.minutes ?? null).toBeNull()
    expect(next.actionItems ?? []).toHaveLength(0)
    expect(next.shareToken ?? null).toBeNull()
    expect(next.attendees?.map((a) => a.user)).toEqual([creator.id, approver.id])
    expect(Date.parse(next.end!) - Date.parse(next.start)).toBe(3_600_000)
  })

  it('stores a reminder rule, rejects a bad one, and never repeats holidays', async () => {
    const start = tehran('2026-12-12T09:00')
    const reminder = await payload.create({
      collection: 'project-reminders',
      data: { kind: 'reminder', project: project.id, recurrence: { count: 3, freq: 'weekly', interval: 1 }, start, title: 'series-test weekly' },
      ...asU(creator),
    })
    expect(reminder.repeats).toBe(true)
    expect(reminder.repeatUntil).toBe(tehran('2026-12-26T09:00'))
    const shown = expandReminder(reminderItem(reminder), Date.parse(start), Date.parse(start) + 60 * DAY)
    expect(shown.map((r) => r.start)).toEqual([start, tehran('2026-12-19T09:00'), tehran('2026-12-26T09:00')])

    await expect(
      payload.create({
        collection: 'project-reminders',
        data: { kind: 'reminder', project: project.id, recurrence: { freq: 'hourly' }, start, title: 'series-test bad' },
        ...asU(creator),
      }),
    ).rejects.toThrow()
    const holiday = await payload.create({
      collection: 'project-reminders',
      data: { kind: 'holiday', recurrence: { freq: 'yearly', interval: 1 }, start, title: 'series-test holiday' },
      overrideAccess: true,
    })
    expect(holiday.recurrence ?? null).toBeNull()
  })
})
