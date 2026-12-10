/**
 * The engine of repeating tasks and meetings (`series`). Every occurrence is a real record; the
 * next one is created right after the latest: when a task occurrence is approved or its due time
 * passes (a missed one stays overdue), when a meeting starts (missed meetings are not back-filled).
 * So a series always has exactly one open, upcoming occurrence.
 *
 * Runs on demand: from the occurrences' hooks (approval, deletion), lazily when the app's pages
 * load (`ensureDueSeries`), and from `POST /api/series/tick` for a scheduler.
 */
import type { Payload, PayloadRequest, Where } from 'payload'

import { relId } from '@/access/taskban/roles'
import { cleanExceptions, nextOccurrence, parseRecurrence, ruleEnd, type Recurrence } from '@/lib/recurrence'
import type { Meeting, Series, Task } from '@/payload-types'

/** What a new task occurrence copies. */
export type TaskTemplate = {
  approvers?: number[]
  assignees?: number[]
  checklists?: { items: string[]; title: string }[]
  description?: unknown
  labels?: number[]
  priority?: null | string
  title: string
}
/** What a new meeting occurrence copies (minutes, action items and the public link never). */
export type MeetingTemplate = {
  agenda?: null | string
  attendees?: number[]
  durationMin?: null | number
  guests?: string[]
  location?: null | string
  project?: null | number
  title: string
}

/** At most this many overdue task occurrences are created in one run. */
const BACKFILL = 12
const MINUTE = 60_000

type Ctx = { payload: Payload; req?: PayloadRequest }
const opts = (ctx: Ctx) => ({ depth: 0, overrideAccess: true, ...(ctx.req ? { req: ctx.req } : {}) })
/** Marks writes made by the engine (kept author, no loops back into the engine). */
export const FROM_SERIES = { fromSeries: true }

const num = (v: unknown) => Number(relId(v))
const nums = (list: unknown) =>
  (Array.isArray(list) ? list : []).map(relId).filter((v) => v !== null).map(Number)

// ---------------------------------------------------------------------------------------------
// Templates from records

/** A task's copyable fields (checklists without their ticks). */
export const taskTemplate = (task: Task): TaskTemplate => ({
  approvers: nums(task.approvers),
  assignees: nums(task.assignees),
  checklists: (task.checklists ?? []).map((c) => ({
    items: (c.items ?? []).map((i) => i.text),
    title: c.title,
  })),
  description: task.description ?? null,
  labels: nums(task.labels),
  priority: task.priority ?? null,
  title: task.title,
})

export const meetingTemplate = (meeting: Meeting): MeetingTemplate => ({
  agenda: meeting.agenda ?? null,
  attendees: (meeting.attendees ?? []).map((a) => num(a.user)),
  durationMin: meeting.end ? Math.round((Date.parse(meeting.end) - Date.parse(meeting.start)) / MINUTE) : null,
  guests: (meeting.guests ?? []).map((g) => g.name),
  location: meeting.location ?? null,
  project: relId(meeting.project) as null | number,
  title: meeting.title,
})

// ---------------------------------------------------------------------------------------------
// Occurrences

const latestOf = async (ctx: Ctx, series: Series): Promise<Meeting | null | Task> => {
  const { docs } = await ctx.payload.find({
    collection: series.kind === 'task' ? 'tasks' : 'meetings',
    ...opts(ctx),
    limit: 1,
    sort: '-occurrenceAt',
    where: { series: { equals: series.id } },
  })
  return (docs[0] as Meeting | Task | undefined) ?? null
}

/** When the next occurrence is due to be created after `latest`. */
const dueAt = (series: Series, latest: Meeting | Task) =>
  series.kind === 'task'
    ? Date.parse((latest as Task).dueDate ?? (latest as Task).occurrenceAt ?? '')
    : Date.parse((latest as Meeting).start)
const canAdvance = (series: Series, latest: Meeting | Task, now: number) =>
  (series.kind === 'task' && Boolean((latest as Task).approved)) || dueAt(series, latest) <= now

/** The project's current people and labels, so a template never carries someone who left. */
const projectScope = async (ctx: Ctx, projectId: number) => {
  const [project, labels] = await Promise.all([
    ctx.payload.findByID({ collection: 'projects', id: projectId, ...opts(ctx), disableErrors: true, select: { members: true } }),
    ctx.payload.find({ collection: 'labels', ...opts(ctx), pagination: false, select: {}, where: { project: { equals: projectId } } }),
  ])
  return {
    labels: new Set(labels.docs.map((l) => l.id)),
    people: new Set((project?.members ?? []).map((m) => num(m.user))),
  }
}

const createTask = async (ctx: Ctx, series: Series, at: Date) => {
  const t = series.template as TaskTemplate
  const projectId = num(series.project)
  const scope = await projectScope(ctx, projectId)
  const people = (list?: number[]) => (list ?? []).filter((id) => scope.people.has(id))
  const start = typeof series.startOffsetMin === 'number' ? new Date(at.getTime() - series.startOffsetMin * MINUTE) : null
  return ctx.payload.create({
    collection: 'tasks',
    ...opts(ctx),
    context: FROM_SERIES,
    data: {
      approvers: people(t.approvers),
      assignees: people(t.assignees),
      checklists: (t.checklists ?? []).map((c) => ({ items: c.items.map((text) => ({ done: false, text })), title: c.title })),
      createdBy: num(series.createdBy),
      description: (t.description ?? null) as Task['description'],
      dueDate: at.toISOString(),
      labels: (t.labels ?? []).filter((id) => scope.labels.has(id)),
      occurrenceAt: at.toISOString(),
      priority: (t.priority ?? undefined) as Task['priority'],
      project: projectId,
      series: series.id,
      startDate: start?.toISOString(),
      status: 'todo',
      title: t.title,
    } as Task,
  })
}

const createMeeting = async (ctx: Ctx, series: Series, at: Date) => {
  const t = series.template as MeetingTemplate
  return ctx.payload.create({
    collection: 'meetings',
    ...opts(ctx),
    context: FROM_SERIES,
    data: {
      agenda: t.agenda ?? null,
      attendees: (t.attendees ?? []).map((user) => ({ present: false, user })),
      createdBy: num(series.createdBy),
      end: t.durationMin ? new Date(at.getTime() + t.durationMin * MINUTE).toISOString() : null,
      guests: (t.guests ?? []).map((name) => ({ name })),
      location: t.location ?? null,
      occurrenceAt: at.toISOString(),
      project: t.project ?? null,
      series: series.id,
      start: at.toISOString(),
      title: t.title,
      workspace: num(series.workspace),
    } as Meeting,
  })
}

/** Creates one occurrence unless it already exists (a concurrent run made it). */
export const createOccurrence = async (ctx: Ctx, series: Series, at: Date) => {
  const collection = series.kind === 'task' ? 'tasks' : 'meetings'
  const { totalDocs } = await ctx.payload.count({
    collection,
    overrideAccess: true,
    ...(ctx.req ? { req: ctx.req } : {}),
    where: { and: [{ series: { equals: series.id } }, { occurrenceAt: { equals: at.toISOString() } }] },
  })
  if (totalDocs) return null
  return series.kind === 'task' ? createTask(ctx, series, at) : createMeeting(ctx, series, at)
}

/** Another run made the same occurrence first (Payload reports the unique index as invalid). */
const isUniqueViolation = (err: unknown) =>
  /duplicate key|unique|occurrence_at/i.test(
    `${(err as { message?: string })?.message ?? err} ${JSON.stringify((err as { data?: unknown })?.data ?? '')}`,
  ) || (err as { code?: string })?.code === '23505'

/**
 * Brings one series up to date and stores when to look again (`nextAt`); returns how many
 * occurrences it created. Tasks: the occurrences due after the latest one (or the first, for a new
 * series), up to BACKFILL. Meetings: the first one still ahead.
 */
export const advanceSeries = async (
  ctx: Ctx,
  seriesOrId: number | Series,
  options: { latest?: Meeting | Task; now?: number } = {},
): Promise<number> => {
  const series =
    typeof seriesOrId === 'number'
      ? await ctx.payload.findByID({ collection: 'series', id: seriesOrId, ...opts(ctx), disableErrors: true })
      : seriesOrId
  if (!series || !series.active) return 0
  const rule = parseRecurrence(series.recurrence)
  if (!rule) return 0
  const now = options.now ?? Date.now()
  const exceptions = cleanExceptions(series.exceptions)

  // Meetings: the first one still ahead always exists (missed ones are not made up for, and one
  // prepared further ahead does not stop the ones before it).
  if (series.kind === 'meeting') {
    const next = nextOccurrence(rule, series.anchor, now, exceptions)
    let made: Meeting | null | Task = null
    if (next)
      try {
        made = await createOccurrence(ctx, series, next)
      } catch (err) {
        if (!isUniqueViolation(err)) throw err
      }
    await ctx.payload.update({
      collection: 'series',
      id: series.id,
      ...opts(ctx),
      data: { nextAt: next ? next.toISOString() : null },
    })
    return made ? 1 : 0
  }

  let latest = options.latest ?? (await latestOf(ctx, series))
  let created = 0
  let ended = false

  if (!latest) {
    const first = nextOccurrence(rule, series.anchor, Date.parse(series.anchor) - 1, exceptions)
    if (first) latest = (await createOccurrence(ctx, series, first)) ?? (await latestOf(ctx, series))
    if (latest) created++
    else ended = true
  }
  while (latest && !ended && created < BACKFILL && canAdvance(series, latest, now)) {
    const next = nextOccurrence(rule, series.anchor, Date.parse(latest.occurrenceAt ?? ''), exceptions)
    if (!next) {
      ended = true
      break
    }
    let made: Meeting | null | Task = null
    try {
      made = await createOccurrence(ctx, series, next)
    } catch (err) {
      if (!isUniqueViolation(err)) throw err
    }
    latest = made ?? (await latestOf(ctx, series))
    if (made) created++
    if (!made) break
  }

  const more = latest && !ended && nextOccurrence(rule, series.anchor, Date.parse(latest.occurrenceAt ?? ''), exceptions)
  await ctx.payload.update({
    collection: 'series',
    id: series.id,
    ...opts(ctx),
    data: { nextAt: latest && more ? new Date(dueAt(series, latest)).toISOString() : null },
  })
  return created
}

let lastSweep = 0
/**
 * Advances every active series whose latest occurrence's time has come. Cheap (one indexed query)
 * and throttled per server process, so pages call it freely before reading tasks or meetings.
 */
export const ensureDueSeries = async (payload: Payload, options: { force?: boolean } = {}) => {
  const now = Date.now()
  if (!options.force && now - lastSweep < 20_000) return 0
  lastSweep = now
  const { docs } = await payload.find({
    collection: 'series',
    depth: 0,
    limit: 200,
    overrideAccess: true,
    where: { and: [{ active: { equals: true } }, { nextAt: { less_than_equal: new Date(now).toISOString() } }] },
  })
  let created = 0
  for (const series of docs) {
    try {
      created += await advanceSeries({ payload }, series, { now })
    } catch (err) {
      payload.logger.error({ err, msg: `series ${series.id}: could not advance` })
    }
  }
  return created
}

// ---------------------------------------------------------------------------------------------
// Changing a series

/** A rule whose `count` is turned into `until`, so moving the anchor keeps the same last day. */
export const fixedEnd = (rule: Recurrence, anchor: string): Recurrence => {
  if (!rule.count) return rule
  const end = ruleEnd(rule, anchor)
  return { ...rule, count: null, until: end?.toISOString() ?? null }
}

/** Future occurrences of a series as a calendar draws them (not created yet). */
export const plannedOccurrences = (series: Series, latestAt: null | string, to: number, limit = 60): Date[] => {
  const rule = parseRecurrence(series.recurrence)
  if (!rule || !series.active) return []
  const from = latestAt ? Date.parse(latestAt) + 1 : Date.parse(series.anchor)
  const out: Date[] = []
  let after = from - 1
  const exceptions = cleanExceptions(series.exceptions)
  while (out.length < limit) {
    const next = nextOccurrence(rule, series.anchor, after, exceptions)
    if (!next || next.getTime() >= to) break
    out.push(next)
    after = next.getTime()
  }
  return out
}

/** A not-yet-created occurrence, for drawing faintly on calendars. */
export type PlannedRow = {
  at: string
  kind: 'meeting' | 'task'
  project: null | number
  seriesId: number
  title: string
  workspace: number
  /** Tasks: who the occurrence will be assigned to. */
  assignees: number[]
}

/**
 * The upcoming occurrences (after each series' latest) of the series the user can read, up to
 * `days` ahead, a few per series.
 */
export const loadPlanned = async (
  payload: Payload,
  user: { id: number },
  { days = 120, kind, projects, workspaces }: { days?: number; kind: 'meeting' | 'task'; projects?: number[]; workspaces?: number[] },
): Promise<PlannedRow[]> => {
  const and: Where[] = [{ kind: { equals: kind } }, { active: { equals: true } }]
  if (projects) and.push({ project: { in: projects } })
  if (workspaces) and.push({ workspace: { in: workspaces } })
  const { docs } = await payload.find({
    collection: 'series',
    depth: 0,
    limit: 100,
    overrideAccess: false,
    user: { ...user, collection: 'users' } as never,
    where: { and },
  })
  const to = Date.now() + days * 86_400_000
  const rows: PlannedRow[] = []
  for (const series of docs) {
    const latest = await latestOf({ payload }, series)
    const template = series.template as MeetingTemplate & TaskTemplate
    for (const at of plannedOccurrences(series, latest?.occurrenceAt ?? null, to, 12))
      rows.push({
        assignees: template.assignees ?? [],
        at: at.toISOString(),
        kind,
        project: (relId(series.project) as null | number) ?? template.project ?? null,
        seriesId: series.id,
        title: template.title,
        workspace: num(series.workspace),
      })
  }
  return rows
}
