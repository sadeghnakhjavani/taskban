'use server'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { asPriority, type Priority } from '@/components/board/priority'
import { asStatus, type TaskStatus } from '@/components/board/status'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { maskMobile } from '@/lib/mobile/normalize'

/** Someone in the history; `null` name when the account is gone. */
export type HistoryPerson = { avatarUrl: null | string; id: number; name: null | string }
/** A named thing (label, project, file); `null` name when it has been deleted since. */
export type HistoryRef = { avatarUrl?: null | string; color?: null | string; id: number | string; name: null | string }

export type HistoryChange =
  | { from: null | string; to: null | string; type: 'title' }
  | { to: null | string; type: 'description' }
  | { from: Priority; to: Priority; type: 'priority' }
  | { from: null | string; to: null | string; type: 'due' }
  | { from: null | string; to: null | string; type: 'start' }
  | { added: HistoryPerson[]; removed: HistoryPerson[]; type: 'assignees' }
  | { added: HistoryPerson[]; removed: HistoryPerson[]; type: 'approvers' }
  | { added: HistoryPerson[]; removed: HistoryPerson[]; type: 'approvals' }
  | { to: boolean; type: 'approved' }
  | { added: HistoryRef[]; removed: HistoryRef[]; type: 'labels' }
  | { added: HistoryRef[]; removed: HistoryRef[]; type: 'attachments' }
  | { from: TaskStatus; to: TaskStatus; type: 'status' }
  | { from: HistoryRef | null; to: HistoryRef | null; type: 'project' }
  | { to: boolean; type: 'completed' }
  | { to: boolean; type: 'archived' }
  | { to: boolean; type: 'pinned' }
  | { added: string[]; done: string[]; removed: string[]; type: 'checklist'; undone: string[] }

export type HistoryEntry = {
  actor: HistoryPerson | null
  at: string
  id: string
} & (
  | { changes: HistoryChange[]; kind: 'update' }
  | { kind: 'comment'; text: string }
  | { kind: 'create'; project: HistoryRef | null }
)

type RichNode = { children?: RichNode[]; text?: string }
const plainText = (doc: unknown): null | string => {
  const flat = (node: RichNode): string => node.text ?? (node.children ?? []).map(flat).join(' ')
  const root = (doc as { root?: RichNode } | null)?.root
  const text = root ? flat(root).replace(/\s+/g, ' ').trim() : ''
  return text || null
}

const idOf = (value: unknown) => {
  const id = relId(value)
  return id === null ? null : Number(id)
}
const idsOf = (value: unknown) =>
  (Array.isArray(value) ? value : [])
    .map(idOf)
    .filter((x): x is number => x !== null && !Number.isNaN(x))
const str = (value: unknown) => (typeof value === 'string' && value ? value : null)

type ChecklistItem = { done: boolean; id: string; text: string }
const itemsOf = (value: unknown): ChecklistItem[] =>
  (Array.isArray(value) ? value : []).flatMap((c) =>
    ((c as { items?: unknown[] })?.items ?? []).map((i) => {
      const item = i as { done?: boolean; id?: string; text?: string }
      return {
        done: Boolean(item.done),
        id: String(item.id ?? item.text ?? ''),
        text: String(item.text ?? ''),
      }
    }),
  )

/**
 * A card's change history, newest first: its activity log (every write, from the board, the task
 * lists or the admin panel) turned into readable changes, plus its comments. Null when the user
 * cannot read the card. Log rows store either ids or (older rows) whole documents, so every value
 * is reduced to ids before comparing; changes that turn out to be no-ops are dropped.
 */
export async function taskHistory(taskId: number): Promise<HistoryEntry[] | null> {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(taskId)) return null
  const payload = await getPayload({ config: configPromise })

  const task = await payload
    .findByID({
      collection: 'tasks',
      depth: 0,
      id: taskId,
      overrideAccess: false,
      select: { title: true },
      user,
    })
    .catch(() => null)
  if (!task) return null

  // No project filter: a card moved between projects keeps its older rows under the old one.
  const [log, comments] = await Promise.all([
    payload.find({
      collection: 'activities',
      depth: 0,
      limit: 300,
      overrideAccess: true,
      sort: '-createdAt',
      where: {
        and: [{ entityType: { equals: 'task' } }, { entityId: { equals: String(taskId) } }],
      },
    }),
    payload.find({
      collection: 'comments',
      depth: 0,
      limit: 300,
      overrideAccess: false,
      sort: '-createdAt',
      user,
      where: { task: { equals: taskId } },
    }),
  ])

  // Everything the rows point at, fetched once.
  const want = {
    labels: new Set<number>(),
    media: new Set<number>(),
    projects: new Set<number>(),
    users: new Set<number>(),
  }
  const add = (set: Set<number>, values: (null | number)[]) =>
    values.forEach((v) => v !== null && set.add(v))
  for (const row of log.docs) {
    add(want.users, [idOf(row.actor)])
    add(want.projects, [idOf(row.project)])
    const diff = (row.diff ?? {}) as Record<string, { from: unknown; to: unknown }>
    for (const side of ['from', 'to'] as const) {
      add(want.users, idsOf(diff.assignees?.[side]))
      add(want.users, idsOf(diff.approvers?.[side]))
      add(want.users, idsOf(diff.approvals?.[side]))
      add(want.labels, idsOf(diff.labels?.[side]))
      add(want.media, idsOf(diff.attachments?.[side]))
      add(want.projects, [idOf(diff.project?.[side])])
    }
  }
  for (const c of comments.docs) add(want.users, [idOf(c.author)])

  const find = <T>(
    collection: 'labels' | 'media' | 'projects' | 'users',
    ids: Set<number>,
    select: Record<string, true>,
  ) =>
    ids.size
      ? payload
          .find({
            collection,
            depth: 1,
            overrideAccess: true,
            pagination: false,
            select,
            where: { id: { in: [...ids] } },
          })
          .then((r) => r.docs as T[])
      : Promise.resolve([] as T[])

  const [users, labels, media, projects] = await Promise.all([
    find<{ avatar?: unknown; id: number; mobile: string; name?: null | string }>(
      'users',
      want.users,
      { avatar: true, mobile: true, name: true },
    ),
    find<{ color: string; id: number; name: string }>('labels', want.labels, {
      color: true,
      name: true,
    }),
    find<{ filename?: null | string; id: number }>('media', want.media, { filename: true }),
    find<{ avatar?: unknown; id: number; name: string }>('projects', want.projects, {
      avatar: true,
      name: true,
    }),
  ])

  const people = new Map(
    users.map((u) => [
      u.id,
      {
        avatarUrl:
          typeof u.avatar === 'object' && u.avatar
            ? ((u.avatar as { url?: string }).url ?? null)
            : null,
        id: u.id,
        name: u.name?.trim() || maskMobile(u.mobile),
      },
    ]),
  )
  const person = (id: null | number): HistoryPerson | null =>
    id === null ? null : (people.get(id) ?? { avatarUrl: null, id, name: null })
  const ref = <T extends { id: number }>(
    rows: T[],
    name: (row: T) => string,
    color?: (row: T) => null | string,
    avatarUrl?: (row: T) => null | string,
  ) => {
    const map = new Map(rows.map((r) => [r.id, r]))
    return (id: null | number): HistoryRef | null => {
      if (id === null) return null
      const row = map.get(id)
      return {
        avatarUrl: row && avatarUrl ? avatarUrl(row) : null,
        color: row && color ? color(row) : null,
        id,
        name: row ? name(row) : null,
      }
    }
  }
  const labelRef = ref(
    labels,
    (l) => l.name,
    (l) => l.color,
  )
  const projectRef = ref(
    projects,
    (p) => p.name,
    undefined,
    (p) => (typeof p.avatar === 'object' && p.avatar ? ((p.avatar as { url?: string }).url ?? null) : null),
  )

  const setDiff = (from: number[], to: number[]) => ({
    added: to.filter((id) => !from.includes(id)),
    removed: from.filter((id) => !to.includes(id)),
  })

  const entries: HistoryEntry[] = []
  for (const row of log.docs) {
    const base = { actor: person(idOf(row.actor)), at: row.createdAt, id: `a${row.id}` }
    if (row.action === 'create') {
      entries.push({ ...base, kind: 'create', project: projectRef(idOf(row.project)) })
      continue
    }
    if (row.action !== 'update') continue
    const diff = (row.diff ?? {}) as Record<string, { from: unknown; to: unknown }>
    const changes: HistoryChange[] = []

    if (diff.title && str(diff.title.from) !== str(diff.title.to))
      changes.push({ from: str(diff.title.from), to: str(diff.title.to), type: 'title' })
    if (diff.description) {
      const from = plainText(diff.description.from)
      const to = plainText(diff.description.to)
      if (from !== to) changes.push({ to, type: 'description' })
    }
    if (diff.priority && asPriority(diff.priority.from) !== asPriority(diff.priority.to))
      changes.push({
        from: asPriority(diff.priority.from),
        to: asPriority(diff.priority.to),
        type: 'priority',
      })
    if (diff.dueDate && str(diff.dueDate.from) !== str(diff.dueDate.to))
      changes.push({ from: str(diff.dueDate.from), to: str(diff.dueDate.to), type: 'due' })
    if (diff.startDate && str(diff.startDate.from) !== str(diff.startDate.to))
      changes.push({ from: str(diff.startDate.from), to: str(diff.startDate.to), type: 'start' })
    if (diff.project && idOf(diff.project.from) !== idOf(diff.project.to))
      changes.push({
        from: projectRef(idOf(diff.project.from)),
        to: projectRef(idOf(diff.project.to)),
        type: 'project',
      })
    if (diff.status && asStatus(diff.status.from) !== asStatus(diff.status.to))
      changes.push({ from: asStatus(diff.status.from), to: asStatus(diff.status.to), type: 'status' })
    // `completed` mirrors the status; only old rows without a status change show it.
    else if (diff.completed && Boolean(diff.completed.from) !== Boolean(diff.completed.to))
      changes.push({ to: Boolean(diff.completed.to), type: 'completed' })
    if (diff.approved && Boolean(diff.approved.from) !== Boolean(diff.approved.to))
      changes.push({ to: Boolean(diff.approved.to), type: 'approved' })
    for (const key of ['approvers', 'approvals'] as const) {
      if (!diff[key]) continue
      const { added, removed } = setDiff(idsOf(diff[key].from), idsOf(diff[key].to))
      if (added.length || removed.length)
        changes.push({
          added: added.map((id) => person(id)!),
          removed: removed.map((id) => person(id)!),
          type: key,
        })
    }
    if (diff.archived && Boolean(diff.archived.from) !== Boolean(diff.archived.to))
      changes.push({ to: Boolean(diff.archived.to), type: 'archived' })
    if (diff.pinned && Boolean(diff.pinned.from) !== Boolean(diff.pinned.to))
      changes.push({ to: Boolean(diff.pinned.to), type: 'pinned' })
    if (diff.assignees) {
      const { added, removed } = setDiff(idsOf(diff.assignees.from), idsOf(diff.assignees.to))
      if (added.length || removed.length)
        changes.push({
          added: added.map((id) => person(id)!),
          removed: removed.map((id) => person(id)!),
          type: 'assignees',
        })
    }
    if (diff.labels) {
      const { added, removed } = setDiff(idsOf(diff.labels.from), idsOf(diff.labels.to))
      if (added.length || removed.length)
        changes.push({
          added: added.map((id) => labelRef(id)!),
          removed: removed.map((id) => labelRef(id)!),
          type: 'labels',
        })
    }
    if (diff.attachments) {
      const { added, removed } = setDiff(idsOf(diff.attachments.from), idsOf(diff.attachments.to))
      // The card's own names for its files, when the same row carries them.
      const names = {
        ...((diff.attachmentNames?.from ?? {}) as Record<string, string>),
        ...((diff.attachmentNames?.to ?? {}) as Record<string, string>),
      }
      const file = (id: number): HistoryRef => ({
        id,
        name: names[String(id)] || media.find((m) => m.id === id)?.filename || null,
      })
      if (added.length || removed.length)
        changes.push({ added: added.map(file), removed: removed.map(file), type: 'attachments' })
    }
    if (diff.checklists) {
      const before = itemsOf(diff.checklists.from)
      const after = itemsOf(diff.checklists.to)
      const was = new Map(before.map((i) => [i.id, i]))
      const now = new Map(after.map((i) => [i.id, i]))
      const change = {
        added: after.filter((i) => !was.has(i.id)).map((i) => i.text),
        done: after
          .filter((i) => was.has(i.id) && i.done && !was.get(i.id)!.done)
          .map((i) => i.text),
        removed: before.filter((i) => !now.has(i.id)).map((i) => i.text),
        type: 'checklist' as const,
        undone: after
          .filter((i) => was.has(i.id) && !i.done && was.get(i.id)!.done)
          .map((i) => i.text),
      }
      if (
        change.added.length ||
        change.done.length ||
        change.removed.length ||
        change.undone.length
      )
        changes.push(change)
    }

    // Rows with only bookkeeping (order, completedAt/By, file names, …) are left out.
    if (changes.length) entries.push({ ...base, changes, kind: 'update' })
  }

  for (const c of comments.docs)
    entries.push({
      actor: person(idOf(c.author)),
      at: c.createdAt,
      id: `c${c.id}`,
      kind: 'comment',
      text: c.body ?? '',
    })

  return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}
