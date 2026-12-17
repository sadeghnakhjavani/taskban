import { relId } from '@/access/taskban/roles'
import { asPriority, PRIORITIES, type Priority } from '@/components/board/priority'
import { asStatus, STATUSES, type TaskStatus } from '@/components/board/status'
import { DAY, TEHRAN } from '@/lib/recurrence'

/** The Radar report's numbers, computed from the tasks the viewer can read. */

export const RANGES = [7, 30, 90] as const
export type Range = (typeof RANGES)[number]
export const asRange = (value: unknown): Range => RANGES.find((r) => String(r) === value) ?? 7

export type ReportTask = {
  approvals?: unknown[] | null
  approved?: boolean | null
  approvers?: unknown[] | null
  archived?: boolean | null
  assignees?: unknown[] | null
  completed?: boolean | null
  completedAt?: null | string
  completedBy?: unknown
  createdAt: string
  createdBy?: unknown
  dueDate?: null | string
  id: number
  priority?: unknown
  project: unknown
  status?: unknown
  title: string
  updatedAt: string
}

// Iran has had no daylight saving since 2022, so days are cut at a fixed offset.

/** The instant the Tehran day containing `ms` starts. */
export const dayStart = (ms: number) => Math.floor((ms + TEHRAN) / DAY) * DAY - TEHRAN

const ids = (value: unknown[] | null | undefined) => (value ?? []).map((v) => Number(relId(v)))
const time = (value?: null | string) => (value ? new Date(value).getTime() : null)

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null

export type Bin = { created: number; done: number; from: number; to: number }
export type Load = { done: number; id: null | number; open: number; overdue: number }
export type Health = { done: number; lastAt: null | number; open: number; overdue: number }

export type Calendar = 'gregory' | 'persian'
export type Month = { created: number; done: number; from: number }
export type Latest = { at: number; by: null | number; title: string }

/** The start of each of the last twelve months of `calendar`, oldest first (Tehran days). */
const monthStarts = (now: number, calendar: Calendar) => {
  const day = new Intl.DateTimeFormat(`en-US-u-ca-${calendar}`, { day: 'numeric', timeZone: 'Asia/Tehran' })
  const starts: number[] = []
  let at = dayStart(now)
  for (let i = 0; i < 12; i++) {
    const first = at - (parseInt(day.format(at), 10) - 1) * DAY
    starts.unshift(first)
    at = first - DAY
  }
  return starts
}

const later = (current: Latest | null, next: Latest) => (current && current.at >= next.at ? current : next)

export type ReportOptions = {
  calendar?: Calendar
  days: Range
  me: number
  /** Only the viewer's own work: assigned to them, created by them or finished by them. */
  mine?: boolean
  now: number
}

export const buildReport = (tasks: ReportTask[], { calendar = 'persian', days, me, mine, now }: ReportOptions) => {
  const today = dayStart(now)
  const start = today - (days - 1) * DAY
  const previous = start - days * DAY

  // A 7-day chart is this calendar week (Saturday first in the Persian calendar, Sunday otherwise),
  // days to come included; daily bars up to a month; weekly (ending today) beyond that.
  const weekday = new Date(today + TEHRAN).getUTCDay()
  const weekFrom = today - ((weekday + (calendar === 'persian' ? 1 : 0)) % 7) * DAY
  const step = days > 30 ? 7 : 1
  const count = Math.ceil(days / step)
  const bins: Bin[] = Array.from({ length: count }, (_, i) => {
    if (days === 7) return { created: 0, done: 0, from: weekFrom + i * DAY, to: weekFrom + (i + 1) * DAY }
    const to = today + DAY - (count - 1 - i) * step * DAY
    return { created: 0, done: 0, from: Math.max(start, to - step * DAY), to }
  })
  const binOf = (at: number) => bins.find((b) => at >= b.from && at < b.to)

  const status = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>
  const priority = Object.fromEntries(PRIORITIES.map((p) => [p, 0])) as Record<Priority, number>
  const loads = new Map<null | number, Load>()
  const health = new Map<number, Health>()
  const urgent: (ReportTask & { due: number })[] = []
  const cycles: number[] = []
  const months: Month[] = monthStarts(now, calendar).map((from) => ({ created: 0, done: 0, from }))
  const monthOf = (at: number) => months.findLast((m) => at >= m.from)
  let lastCreated: Latest | null = null
  let lastDone: Latest | null = null
  let totalCreated = 0
  let totalDone = 0
  const approvals: ReportTask[] = []
  let awaiting = 0
  let done = 0
  let donePrevious = 0
  let created = 0
  let open = 0
  let overdue = 0

  for (const task of tasks) {
    const assignees = ids(task.assignees)
    const assigned = !mine || assignees.includes(me)
    const authored = !mine || Number(relId(task.createdBy)) === me
    const finisher = !mine || assignees.includes(me) || Number(relId(task.completedBy)) === me
    const createdAt = time(task.createdAt)!
    const completedAt = task.completed && finisher ? time(task.completedAt) : null
    const inRange = completedAt !== null && completedAt >= start
    const project = Number(relId(task.project))

    // History counts archived cards too; the current state does not.
    if (authored) {
      totalCreated++
      const month = monthOf(createdAt)
      if (month) month.created++
      const by = relId(task.createdBy)
      lastCreated = later(lastCreated, { at: createdAt, by: by === null ? null : Number(by), title: task.title })
      if (createdAt >= start) {
        created++
        const bin = binOf(createdAt)
        if (bin) bin.created++
      }
    }
    if (completedAt !== null) {
      totalDone++
      const month = monthOf(completedAt)
      if (month) month.done++
      const by = relId(task.completedBy)
      lastDone = later(lastDone, { at: completedAt, by: by === null ? null : Number(by), title: task.title })
    }
    if (inRange) {
      done++
      cycles.push(completedAt - createdAt)
      const bin = binOf(completedAt)
      if (bin) bin.done++
    } else if (completedAt !== null && completedAt >= previous) donePrevious++

    // Waiting for a tick: the viewer's own, or (workspace) anyone's.
    const waiting =
      !task.archived &&
      asStatus(task.status) === 'done' &&
      (mine ? ids(task.approvers).includes(me) && !ids(task.approvals).includes(me) : !task.approved)
    if (waiting) {
      awaiting++
      approvals.push(task)
    }

    if (!assigned && !inRange) continue
    const row = health.get(project) ?? { done: 0, lastAt: null, open: 0, overdue: 0 }
    health.set(project, row)
    row.lastAt = Math.max(row.lastAt ?? 0, time(task.updatedAt) ?? 0)
    if (inRange) row.done++

    const owners: (null | number)[] = assignees.length ? assignees : [null]
    const load = (id: null | number) => {
      const found = loads.get(id) ?? { done: 0, id, open: 0, overdue: 0 }
      loads.set(id, found)
      return found
    }
    if (inRange) for (const id of assignees) load(id).done++
    if (task.archived || !assigned) continue

    const state = asStatus(task.status)
    status[state]++
    if (task.completed) continue

    open++
    row.open++
    priority[asPriority(task.priority)]++
    const due = time(task.dueDate)
    // Same rule as the «overdue» filter of the tasks page.
    const late = due !== null && due < now
    if (late) {
      overdue++
      row.overdue++
    }
    if (due !== null && due < today + 8 * DAY) urgent.push({ ...task, due })
    for (const id of owners) {
      load(id).open++
      if (late) load(id).overdue++
    }
  }

  return {
    /** The cards `awaiting` counts. */
    approvals,
    awaiting,
    bins,
    created,
    /** Average time from creation to done, in ms; null when nothing was finished. */
    cycle: mean(cycles),
    done,
    donePrevious,
    health,
    lastCreated: lastCreated as Latest | null,
    lastDone: lastDone as Latest | null,
    loads: [...loads.values()].sort((a, b) => b.open - a.open || b.done - a.done),
    months,
    open,
    overdue,
    priority,
    status,
    totalCreated,
    totalDone,
    urgent: urgent.sort((a, b) => a.due - b.due),
  }
}
