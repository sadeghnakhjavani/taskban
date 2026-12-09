import { APIError, Forbidden, type CollectionBeforeChangeHook } from 'payload'

import { projectRole } from '@/access/taskban/projectAccess'
import { isPanelUser, relId, sameId, userId } from '@/access/taskban/roles'

export const TASK_STATUSES = ['todo', 'doing', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

type Item = { id?: string | null; text?: string; done?: boolean | null; doneBy?: unknown; doneAt?: string | null }
type Checklist = { id?: string | null; title?: string; items?: Item[] | null }

const ids = (value: unknown): string[] => {
  const list = Array.isArray(value) ? value : []
  return [...new Set(list.map((v) => relId(v)).filter((v) => v !== null).map(String))]
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/**
 * Status, approvers and approval of a task:
 * - `approvers` change only by a project admin or the task's creator. With none set, they are the
 *   assignees. A task with neither cannot be `done`.
 * - Each approver ticks only themselves (`approvals`), and only while the task is `done`.
 *   `approved` is true once every approver has ticked.
 * - Leaving `done`, or a new approver, clears every tick.
 * - `completed`/`completedAt`/`completedBy` mirror entering `done`; checklist ticks are stamped.
 * System calls (no user) and panel users are trusted.
 */
export const taskApproval: CollectionBeforeChangeHook = async ({ context, data, operation, originalDoc, req }) => {
  const uid = userId(req.user)
  // `moveTask` checks the move itself (creator or admin of the source project).
  const trusted = !req.user || isPanelUser(req.user) || Boolean(context?.moveProject)
  const prev = operation === 'update' ? (originalDoc ?? {}) : {}
  const now = new Date().toISOString()

  const isCreator = operation === 'create' || (uid !== null && sameId(prev.createdBy, uid))
  const canManageApprovers = async () =>
    trusted || isCreator || (await projectRole(req, data.project ?? prev.project)) === 'admin'

  // --- status
  const prevStatus: string = prev.status ?? 'todo'
  const status: string = data.status ?? prevStatus
  if (!(TASK_STATUSES as readonly string[]).includes(status)) throw new APIError('Invalid status.', 400)
  data.status = status

  // --- approvers
  const assignees = ids(data.assignees ?? prev.assignees)
  const prevApprovers = ids(prev.approvers)
  let approvers = data.approvers === undefined ? prevApprovers : ids(data.approvers)
  if (!sameSet(approvers, prevApprovers) && !(await canManageApprovers()))
    throw new APIError('Only the project admin or the task creator changes approvers.', 403)
  if (!approvers.length && assignees.length) approvers = assignees
  data.approvers = approvers.map(Number)

  if (status === 'done' && !approvers.length)
    throw new APIError('Assign someone before marking this task done.', 400)

  // --- approvals (ticks)
  const prevApprovals = ids(prev.approvals)
  let approvals = data.approvals === undefined ? prevApprovals : ids(data.approvals)
  if (!trusted) {
    const changed = [
      ...approvals.filter((x) => !prevApprovals.includes(x)),
      ...prevApprovals.filter((x) => !approvals.includes(x)),
    ]
    // Nobody ticks (or unticks) for someone else.
    if (changed.some((x) => x !== String(uid))) throw new Forbidden(req.t)
    if (changed.length && !approvers.includes(String(uid))) throw new Forbidden(req.t)
    if (approvals.some((x) => !prevApprovals.includes(x)) && status !== 'done')
      throw new APIError('Approve a task once it is done.', 400)
  }
  const addedApprover = approvers.some((x) => !prevApprovers.includes(x)) && operation === 'update'
  if (status !== 'done' || addedApprover) approvals = []
  approvals = approvals.filter((x) => approvers.includes(x))
  data.approvals = approvals.map(Number)
  data.approved = approvers.length > 0 && approvers.every((x) => approvals.includes(x))

  // --- completion stamp
  const done = status === 'done'
  data.completed = done
  if (done && prevStatus !== 'done') {
    data.completedAt = now
    data.completedBy = uid ?? null
  } else if (!done) {
    data.completedAt = null
    data.completedBy = null
  } else {
    data.completedAt = prev.completedAt ?? null
    data.completedBy = relId(prev.completedBy) ?? null
  }

  // --- checklist items: anyone in the project ticks; we stamp who and when.
  if (Array.isArray(data.checklists)) {
    const prevItems = new Map<string, Item>()
    for (const cl of (prev.checklists ?? []) as Checklist[])
      for (const item of cl.items ?? []) if (item.id) prevItems.set(item.id, item)
    for (const cl of data.checklists as Checklist[]) {
      for (const item of cl.items ?? []) {
        const before = item.id ? prevItems.get(item.id) : undefined
        const wasDone = Boolean(before?.done)
        const isDone = Boolean(item.done)
        if (isDone !== wasDone) {
          item.doneBy = isDone ? (uid ?? null) : null
          item.doneAt = isDone ? now : null
        } else {
          item.doneBy = before ? (relId(before.doneBy) ?? null) : null
          item.doneAt = before?.doneAt ?? null
        }
      }
    }
  }
  return data
}

/**
 * Files on a task: everyone in the project may add; removing or renaming an existing file is for
 * the task's creator, its assignees and project admins.
 */
export const guardAttachments: CollectionBeforeChangeHook = async ({ context, data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc || !req.user || isPanelUser(req.user) || context?.moveProject) return data
  const before = ids(originalDoc.attachments)
  const removed = data.attachments !== undefined && before.some((x) => !ids(data.attachments).includes(x))
  const prevNames = (originalDoc.attachmentNames ?? {}) as Record<string, string>
  const nextNames = (data.attachmentNames ?? prevNames) as Record<string, string>
  const renamed =
    data.attachmentNames !== undefined &&
    before.some((x) => (prevNames[x] ?? null) !== (nextNames?.[x] ?? null) && ids(data.attachments ?? before).includes(x))
  if (!removed && !renamed) return data
  if (await canManageTaskFiles(req, originalDoc)) return data
  throw new APIError('Only the task creator, its assignees or a project admin manage its files.', 403)
}

/** Creator, assignee or project admin of a task (panel: always). */
export const canManageTaskFiles = async (
  req: Parameters<CollectionBeforeChangeHook>[0]['req'],
  task: { assignees?: unknown; createdBy?: unknown; project?: unknown },
) => {
  if (isPanelUser(req.user)) return true
  const uid = userId(req.user)
  if (uid === null) return false
  if (sameId(task.createdBy, uid)) return true
  if (ids(task.assignees).includes(String(uid))) return true
  return (await projectRole(req, task.project)) === 'admin'
}
