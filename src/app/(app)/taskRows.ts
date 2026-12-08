import type { Payload, Where } from 'payload'

import { isOrgAdmin, relId, sameId } from '@/access/taskban/roles'
import type { BoardMember } from '@/components/board/Board'
import type { ProjectTaskData } from '@/components/board/ProjectTasks'
import { asPriority } from '@/components/board/priority'
import { byOrder } from '@/lib/order'
import type { User } from '@/payload-types'

type RichNode = { children?: RichNode[]; text?: string }

/** A rich-text (Lexical) description as plain text, paragraphs joined by spaces. */
const plainText = (doc: unknown): string => {
  const flat = (node: RichNode): string => node.text ?? (node.children ?? []).map(flat).join(' ')
  const root = (doc as { root?: RichNode } | null)?.root
  return root ? flat(root).replace(/\s+/g, ' ').trim() : ''
}

const ids = (value: unknown) =>
  ((value ?? []) as unknown[]).map(relId).filter((x): x is number => typeof x === 'number')

/**
 * Everything the task list shows, for one project or (without `projectId`) every project the
 * user can see. Read as the user, like the board: cards in archived columns stay off the list.
 *
 * Whose cards: the org owner/admin sees every card; a project admin every card of the projects
 * they run; everyone else (members, viewers) only the cards assigned to them.
 */
export const loadTaskRows = async (
  payload: Payload,
  user: User,
  projectId?: number,
): Promise<ProjectTaskData> => {
  const asUser = { overrideAccess: false, user } as const
  const inScope: Where = projectId === undefined ? {} : { project: { equals: projectId } }

  const projects = await payload.find({
    collection: 'projects',
    depth: 0,
    pagination: false,
    select: { color: true, members: true, name: true },
    sort: 'name',
    where: projectId === undefined ? {} : { id: { equals: projectId } },
    ...asUser,
  })
  const runs = projects.docs
    .filter((p) => (p.members ?? []).some((m) => sameId(m.user, user.id) && m.role === 'admin'))
    .map((p) => p.id)
  const whose: Where = isOrgAdmin(user)
    ? {}
    : {
        or: [...(runs.length ? [{ project: { in: runs } }] : []), { assignees: { in: [user.id] } }],
      }

  const [lists, tasks, labels] = await Promise.all([
    payload.find({
      collection: 'lists',
      depth: 0,
      pagination: false,
      where: { and: [inScope, { archived: { not_equals: true } }] },
      ...asUser,
    }),
    payload.find({
      collection: 'tasks',
      depth: 0,
      pagination: false,
      select: {
        assignees: true,
        attachments: true,
        checklists: true,
        completed: true,
        createdAt: true,
        createdBy: true,
        description: true,
        dueDate: true,
        labels: true,
        list: true,
        priority: true,
        project: true,
        title: true,
        updatedAt: true,
      },
      where: { and: [inScope, whose, { archived: { not_equals: true } }] },
      ...asUser,
    }),
    payload.find({
      collection: 'labels',
      depth: 0,
      pagination: false,
      sort: 'name',
      where: inScope,
      ...asUser,
    }),
  ])

  // Fellow members' names and photos only (no other account fields reach the browser).
  const memberIds = [
    ...new Set(projects.docs.flatMap((p) => (p.members ?? []).map((m) => relId(m.user)))),
  ].filter((x): x is number => typeof x === 'number')
  const people = memberIds.length
    ? await payload.find({
        collection: 'users',
        depth: 1,
        overrideAccess: true,
        pagination: false,
        select: { avatar: true, mobile: true, name: true },
        where: { id: { in: memberIds } },
      })
    : { docs: [] }
  const members: BoardMember[] = people.docs.map((u) => ({
    avatarUrl: typeof u.avatar === 'object' && u.avatar ? (u.avatar.url ?? null) : null,
    display: u.name?.trim() || u.mobile,
    id: u.id,
    name: u.name?.trim() || null,
  }))

  const active = new Set(lists.docs.map((l) => l.id))

  return {
    labels: labels.docs.map((l) => ({
      color: l.color,
      createdBy: relId(l.createdBy) as null | number,
      id: l.id,
      name: l.name,
    })),
    lists: lists.docs
      .sort(byOrder)
      .map((l) => ({ color: l.color ?? null, id: l.id, title: l.title })),
    meId: user.id,
    members,
    // Nothing here is anyone else's card: the empty list says so.
    mineOnly: !isOrgAdmin(user) && runs.length === 0,
    projects: projects.docs.map((p) => ({ color: p.color ?? null, id: p.id, name: p.name })),
    tasks: tasks.docs
      .filter((task) => active.has(Number(relId(task.list))))
      .map((task) => {
        const items = (task.checklists ?? []).flatMap((c) => c.items ?? [])
        return {
          assignees: ids(task.assignees),
          attachments: (task.attachments ?? []).length,
          checklist: { done: items.filter((i) => i.done).length, total: items.length },
          completed: Boolean(task.completed),
          createdAt: task.createdAt,
          createdBy: relId(task.createdBy) as null | number,
          dueDate: task.dueDate ?? null,
          id: task.id,
          labels: ids(task.labels),
          list: Number(relId(task.list)),
          priority: asPriority(task.priority),
          project: Number(relId(task.project)),
          searchText: [plainText(task.description), ...items.map((i) => i.text)].join(' '),
          title: task.title,
          updatedAt: task.updatedAt,
        }
      }),
  }
}
