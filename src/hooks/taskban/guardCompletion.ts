import { Forbidden, type CollectionBeforeChangeHook } from 'payload'

import { isPanelUser, userId, relId, sameId } from '@/access/taskban/roles'

type Item = { id?: string | null; text?: string; done?: boolean | null; doneBy?: unknown; doneAt?: string | null }
type Checklist = { id?: string | null; title?: string; items?: Item[] | null }

/**
 * Only assignees may tick task completion or checklist items — not even project admins.
 * Assignees are taken from the ORIGINAL doc on update, so nobody can add themselves
 * and tick in the same request. Also fills doneBy/doneAt/completedBy/completedAt.
 */
export const guardCompletion: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  const uid = userId(req.user)
  // System calls (no user) and panel developers are trusted.
  const trusted = !req.user || isPanelUser(req.user)
  const assignees: unknown[] =
    (operation === 'update' ? originalDoc?.assignees : data.assignees) ?? []
  const isAssignee = uid !== null && assignees.some((a) => sameId(a, uid))
  const actor = uid ?? null
  const now = new Date().toISOString()

  const deny = () => {
    throw new Forbidden(req.t)
  }

  // --- task completion
  const prevCompleted = Boolean(originalDoc?.completed)
  const nextCompleted = data.completed === undefined ? prevCompleted : Boolean(data.completed)
  if (nextCompleted !== prevCompleted) {
    if (!trusted && !isAssignee) deny()
    data.completed = nextCompleted
    data.completedBy = nextCompleted ? actor : null
    data.completedAt = nextCompleted ? now : null
  } else {
    data.completed = prevCompleted
    data.completedBy = originalDoc?.completedBy ?? null
    data.completedAt = originalDoc?.completedAt ?? null
  }

  // --- checklist items
  if (Array.isArray(data.checklists)) {
    const prevItems = new Map<string, Item>()
    for (const cl of (originalDoc?.checklists ?? []) as Checklist[]) {
      for (const item of cl.items ?? []) if (item.id) prevItems.set(item.id, item)
    }
    for (const cl of data.checklists as Checklist[]) {
      for (const item of cl.items ?? []) {
        const prev = item.id ? prevItems.get(item.id) : undefined
        const prevDone = Boolean(prev?.done)
        const nextDone = Boolean(item.done)
        if (nextDone !== prevDone) {
          if (!trusted && !isAssignee) deny()
          item.doneBy = nextDone ? actor : null
          item.doneAt = nextDone ? now : null
        } else {
          item.done = prevDone
          item.doneBy = prev ? (relId(prev.doneBy) ?? null) : null
          item.doneAt = prev?.doneAt ?? null
        }
      }
    }
  }
  return data
}
