'use server'

import configPromise from '@payload-config'
import { getPayload, type Payload } from 'payload'

import { isWorkspaceOwner, relId, sameId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { parseRecurrence, type Recurrence } from '@/lib/recurrence'
import {
  advanceSeries,
  createOccurrence,
  FROM_SERIES,
  fixedEnd,
  meetingTemplate,
  plannedOccurrences,
  taskTemplate,
} from '@/lib/series'
import { workspaceRoleOf } from '@/lib/workspace'
import type { Meeting, Series, Task, User } from '@/payload-types'

type Result = { error?: string }

/** One past or upcoming occurrence, for the history strip and the series navigation. */
export type OccurrenceRow = {
  approved: boolean
  at: string
  done: boolean
  id: number
  /** Done (tasks: completed) no later than due. */
  onTime: boolean
}
export type SeriesInfo = {
  active: boolean
  anchor: string
  canManage: boolean
  history: OccurrenceRow[]
  id: number
  kind: 'meeting' | 'task'
  /** Not created yet (meetings: can be prepared ahead). */
  planned: string[]
  rule: Recurrence
}

const setup = async () => {
  const user = await getCurrentUser()
  if (!user) throw new Error('Unauthorized')
  const payload = await getPayload({ config: configPromise })
  const { t } = await getI18n()
  return { payload, t, user }
}

/** Tasks: the series' creator or a project admin (the workspace owner counts as one). */
const managesTask = async (payload: Payload, user: User, projectId: unknown, createdBy: unknown) => {
  if (sameId(createdBy, user.id)) return true
  const project = await payload.findByID({
    collection: 'projects',
    id: Number(relId(projectId)),
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    select: { members: true, workspace: true },
  })
  if (!project) return false
  if (isWorkspaceOwner(await workspaceRoleOf(user, project.workspace))) return true
  return project.members?.find((m) => sameId(m.user, user.id))?.role === 'admin'
}
/** Meetings: the series' (or meeting's) creator or the workspace owner. */
const managesMeeting = async (user: User, workspaceId: unknown, createdBy: unknown) =>
  sameId(createdBy, user.id) || isWorkspaceOwner(await workspaceRoleOf(user, workspaceId))

const canManage = (payload: Payload, user: User, series: Series) =>
  series.kind === 'task'
    ? managesTask(payload, user, series.project, series.createdBy)
    : managesMeeting(user, series.workspace, series.createdBy)

/** A series the user can read, or null. */
const readSeries = (payload: Payload, user: User, id: number) =>
  payload.findByID({ collection: 'series', id, depth: 0, disableErrors: true, overrideAccess: false, user })

const minutes = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 60_000)

// ---------------------------------------------------------------------------------------------
// Tasks

/**
 * Makes a task repeat: it becomes the first occurrence of a new series (its due date the anchor).
 * Any member who may edit the task may do this, and becomes the series' creator.
 */
export async function makeTaskRecurring(taskId: number, value: Recurrence): Promise<Result> {
  const { payload, t, user } = await setup()
  const rule = parseRecurrence(value)
  const task = await payload.findByID({ collection: 'tasks', id: taskId, depth: 0, disableErrors: true, overrideAccess: false, user })
  if (!task || !rule) return { error: t('common.error') }
  if (task.series) return updateTaskSeries(Number(relId(task.series)), { fromTaskId: taskId, rule })
  if (!task.dueDate) return { error: t('repeat.series.needsDue') }
  const project = await payload.findByID({ collection: 'projects', id: Number(relId(task.project)), depth: 0, overrideAccess: true, select: { members: true, workspace: true } })
  const series = await payload.create({
    collection: 'series',
    depth: 0,
    overrideAccess: true,
    data: {
      active: true,
      anchor: task.dueDate,
      createdBy: user.id,
      exceptions: [],
      kind: 'task',
      project: project.id,
      recurrence: rule,
      startOffsetMin: task.startDate ? minutes(task.startDate, task.dueDate) : null,
      template: taskTemplate(task),
      workspace: Number(relId(project.workspace)),
    },
  })
  await payload.update({
    collection: 'tasks',
    id: task.id,
    context: { ...FROM_SERIES, skipActivity: true },
    data: { occurrenceAt: task.dueDate, series: series.id },
    depth: 0,
    overrideAccess: true,
  })
  await advanceSeries({ payload }, series.id)
  return {}
}

/**
 * "This and following": the series takes this occurrence's fields as its template and its due date
 * as the new anchor (with `rule`, when given, as the new rule). Later occurrences not started yet
 * are made again from it.
 */
export async function updateTaskSeries(
  seriesId: number,
  { fromTaskId, rule: value }: { fromTaskId: number; rule?: Recurrence },
): Promise<Result> {
  const { payload, t, user } = await setup()
  const series = await readSeries(payload, user, seriesId)
  if (!series || series.kind !== 'task') return { error: t('common.error') }
  if (!(await canManage(payload, user, series))) return { error: t('repeat.series.forbidden') }
  const task = await payload.findByID({ collection: 'tasks', id: fromTaskId, depth: 0, disableErrors: true, overrideAccess: false, user })
  if (!task || !sameId(task.series, seriesId) || !task.dueDate) return { error: t('repeat.series.needsDue') }
  const old = parseRecurrence(series.recurrence)!
  const rule = value ? parseRecurrence(value) : fixedEnd(old, series.anchor)
  if (!rule) return { error: t('common.error') }

  // Later occurrences nobody started: made again from the new template and dates.
  await payload.delete({
    collection: 'tasks',
    context: { seriesCascade: true },
    overrideAccess: true,
    where: {
      and: [
        { series: { equals: seriesId } },
        { occurrenceAt: { greater_than: task.occurrenceAt ?? task.dueDate } },
        { status: { equals: 'todo' } },
      ],
    },
  })
  await payload.update({
    collection: 'tasks',
    id: task.id,
    context: { ...FROM_SERIES, skipActivity: true },
    data: { occurrenceAt: task.dueDate },
    depth: 0,
    overrideAccess: true,
  })
  await payload.update({
    collection: 'series',
    id: seriesId,
    depth: 0,
    overrideAccess: true,
    data: {
      active: true,
      anchor: task.dueDate,
      recurrence: rule,
      startOffsetMin: task.startDate ? minutes(task.startDate, task.dueDate) : null,
      template: taskTemplate(task),
    },
  })
  await advanceSeries({ payload }, seriesId)
  return {}
}

// ---------------------------------------------------------------------------------------------
// Meetings

/** Makes a meeting repeat (its creator or the workspace owner): it becomes the first occurrence. */
export async function makeMeetingRecurring(meetingId: number, value: Recurrence): Promise<Result> {
  const { payload, t, user } = await setup()
  const rule = parseRecurrence(value)
  const meeting = await payload.findByID({ collection: 'meetings', id: meetingId, depth: 0, disableErrors: true, overrideAccess: false, user })
  if (!meeting || !rule) return { error: t('common.error') }
  if (meeting.series) return updateMeetingSeries(Number(relId(meeting.series)), { fromMeetingId: meetingId, rule })
  if (!(await managesMeeting(user, meeting.workspace, meeting.createdBy))) return { error: t('repeat.series.forbidden') }
  const template = meetingTemplate(meeting)
  const series = await payload.create({
    collection: 'series',
    depth: 0,
    overrideAccess: true,
    data: {
      active: true,
      anchor: meeting.start,
      createdBy: Number(relId(meeting.createdBy) ?? user.id),
      exceptions: [],
      kind: 'meeting',
      people: template.attendees ?? [],
      recurrence: rule,
      template,
      workspace: Number(relId(meeting.workspace)),
    },
  })
  await payload.update({
    collection: 'meetings',
    id: meeting.id,
    context: FROM_SERIES,
    data: { occurrenceAt: meeting.start, series: series.id },
    depth: 0,
    overrideAccess: true,
  })
  await advanceSeries({ payload }, series.id)
  return {}
}

/** "This and following" for meetings: this one's fields and start become the series'. */
export async function updateMeetingSeries(
  seriesId: number,
  { fromMeetingId, rule: value }: { fromMeetingId: number; rule?: Recurrence },
): Promise<Result> {
  const { payload, t, user } = await setup()
  const series = await readSeries(payload, user, seriesId)
  if (!series || series.kind !== 'meeting') return { error: t('common.error') }
  if (!(await canManage(payload, user, series))) return { error: t('repeat.series.forbidden') }
  const meeting = await payload.findByID({ collection: 'meetings', id: fromMeetingId, depth: 0, disableErrors: true, overrideAccess: false, user })
  if (!meeting || !sameId(meeting.series, seriesId)) return { error: t('common.error') }
  const old = parseRecurrence(series.recurrence)!
  const rule = value ? parseRecurrence(value) : fixedEnd(old, series.anchor)
  if (!rule) return { error: t('common.error') }
  const template = meetingTemplate(meeting)

  // Later meetings without minutes or notes yet: made again from the new template and times.
  const later = await payload.find({
    collection: 'meetings',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { actionItems: true, minutes: true },
    where: { and: [{ series: { equals: seriesId } }, { occurrenceAt: { greater_than: meeting.occurrenceAt ?? meeting.start } }] },
  })
  const blank = later.docs.filter((m) => !m.minutes?.trim() && !m.actionItems?.length).map((m) => m.id)
  if (blank.length)
    await payload.delete({ collection: 'meetings', context: { seriesCascade: true }, overrideAccess: true, where: { id: { in: blank } } })
  await payload.update({
    collection: 'meetings',
    id: meeting.id,
    context: FROM_SERIES,
    data: { occurrenceAt: meeting.start },
    depth: 0,
    overrideAccess: true,
  })
  await payload.update({
    collection: 'series',
    id: seriesId,
    depth: 0,
    overrideAccess: true,
    data: { active: true, anchor: meeting.start, people: template.attendees ?? [], recurrence: rule, template },
  })
  await advanceSeries({ payload }, seriesId)
  return {}
}

/**
 * Opens a planned meeting of a series ahead of time (to write its agenda, say): creates it if
 * needed and returns its id. Any attendee may do this.
 */
export async function prepareOccurrence(seriesId: number, at: string): Promise<{ error?: string; id?: number }> {
  const { payload, t, user } = await setup()
  const series = await readSeries(payload, user, seriesId)
  if (!series || series.kind !== 'meeting') return { error: t('common.error') }
  const when = new Date(at).toISOString()
  const existing = await payload.find({
    collection: 'meetings',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { and: [{ series: { equals: seriesId } }, { occurrenceAt: { equals: when } }] },
  })
  if (existing.docs[0]) return { id: existing.docs[0].id }
  const planned = plannedOccurrences(series, null, Date.parse(when) + 1, 2000)
  if (!planned.some((d) => d.toISOString() === when) || Date.parse(when) < Date.now()) return { error: t('common.error') }
  const created = await createOccurrence({ payload }, series, new Date(when))
  if (!created) return { error: t('common.error') }
  return { id: created.id }
}

// ---------------------------------------------------------------------------------------------
// Both

/** Stops a series: no new occurrences; the ones made stay. */
export async function stopSeries(seriesId: number): Promise<Result> {
  const { payload, t, user } = await setup()
  const series = await readSeries(payload, user, seriesId)
  if (!series) return { error: t('common.error') }
  if (!(await canManage(payload, user, series))) return { error: t('repeat.series.forbidden') }
  await payload.update({ collection: 'series', id: seriesId, depth: 0, overrideAccess: true, data: { active: false, nextAt: null } })
  return {}
}

/** The rule, who may change it, the last occurrences and the next planned ones. */
export async function seriesInfo(seriesId: number): Promise<null | SeriesInfo> {
  const { payload, user } = await setup()
  const series = await readSeries(payload, user, seriesId)
  const rule = series && parseRecurrence(series.recurrence)
  if (!series || !rule) return null
  const kind = series.kind as 'meeting' | 'task'
  const rows: OccurrenceRow[] =
    kind === 'task'
      ? (
          await payload.find({
            collection: 'tasks',
            depth: 0,
            limit: 12,
            overrideAccess: true,
            select: { approved: true, completedAt: true, dueDate: true, occurrenceAt: true, status: true },
            sort: '-occurrenceAt',
            where: { series: { equals: seriesId } },
          })
        ).docs.map((d: Partial<Task> & { id: number }) => ({
          approved: Boolean(d.approved),
          at: d.occurrenceAt ?? d.dueDate ?? '',
          done: d.status === 'done',
          id: d.id,
          onTime: Boolean(d.completedAt && d.dueDate && Date.parse(d.completedAt) <= Date.parse(d.dueDate)),
        }))
      : (
          await payload.find({
            collection: 'meetings',
            depth: 0,
            limit: 24,
            overrideAccess: true,
            select: { minutes: true, occurrenceAt: true, start: true },
            sort: '-occurrenceAt',
            where: { series: { equals: seriesId } },
          })
        ).docs.map((d: Partial<Meeting> & { id: number }) => ({
          approved: false,
          at: d.occurrenceAt ?? d.start ?? '',
          done: Boolean(d.minutes?.trim()),
          id: d.id,
          onTime: true,
        }))
  const latest = rows[0]?.at ?? null
  return {
    active: Boolean(series.active),
    anchor: series.anchor,
    canManage: await canManage(payload, user, series),
    history: rows.reverse(),
    id: series.id,
    kind,
    planned: plannedOccurrences(series, latest, Date.now() + 120 * 86_400_000, 8).map((d) => d.toISOString()),
    rule: { ...rule },
  }
}
