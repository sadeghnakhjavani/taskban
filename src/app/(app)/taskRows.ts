import { createLocalReq, type Payload, type PayloadRequest, type Where } from 'payload'

import { projectRole } from '@/access/taskban/projectAccess'
import { relId } from '@/access/taskban/roles'
import type { BoardMember } from '@/components/board/Board'
import type { ProjectTaskData } from '@/components/board/ProjectTasks'
import { asPriority } from '@/components/board/priority'
import { asStatus } from '@/components/board/status'
import { getActiveWorkspace } from '@/lib/workspace'
import type { User } from '@/payload-types'
import { ensureDueSeries } from '@/lib/series'
import { purgeOldTaskTrash, WITH_TRASHED } from '@/lib/taskTrash'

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
 * Everything the task list shows, for one project or (without `projectId`) every project of the
 * active workspace the user can see. Read as the user, like the board: every project member sees
 * every card of the project; archived cards stay off the list.
 */
export const loadTaskRows = async (
  payload: Payload,
  user: User,
  projectId?: number,
  /** The cards in the trash instead (expired ones are deleted for good on the way in). */
  { trash = false }: { trash?: boolean } = {},
): Promise<ProjectTaskData> => {
  const asUser = { overrideAccess: false, user } as const
  // Repeating tasks whose next occurrence is due appear before the list is read.
  await ensureDueSeries(payload)

  const projects = await payload.find({
    collection: 'projects',
    depth: 0,
    pagination: false,
    sort: 'name',
    select: { avatar: true, color: true, members: true, name: true, workspace: true },
    where:
      projectId === undefined
        ? { workspace: { equals: (await getActiveWorkspace(user)).id } }
        : { id: { equals: projectId } },
    ...asUser,
  })
  const projectIds = projects.docs.map((p) => p.id)
  const avatarIds = projects.docs.map((p) => relId(p.avatar)).filter((id) => id !== null)
  const avatarDocs = avatarIds.length
    ? (
        await payload.find({
          collection: 'media',
          depth: 0,
          pagination: false,
          where: { id: { in: avatarIds } },
          ...asUser,
        })
      ).docs
    : []
  const avatars = new Map(
    avatarDocs.flatMap((m) => (m.url ? [[String(m.id), m.url] as const] : [])),
  )
  const inScope: Where = { project: { in: projectIds.length ? projectIds : [0] } }
  if (trash) await purgeOldTaskTrash(payload, projectIds)
  // In the trash: who may restore or delete each card (its creator or a project admin).
  const roleReq = trash
    ? await createLocalReq({ user: { ...user, collection: 'users' } as PayloadRequest['user'] & object }, payload)
    : null
  const [tasks, labels] = await Promise.all([
    payload.find({
      collection: 'tasks',
      depth: 0,
      pagination: false,
      select: {
        approvals: true,
        approved: true,
        approvers: true,
        assignees: true,
        completedAt: true,
        completedBy: true,
        attachments: true,
        checklists: true,
        completed: true,
        cover: true,
        createdAt: true,
        createdBy: true,
        dependsOn: true,
        description: true,
        dueDate: true,
        labels: true,
        priority: true,
        project: true,
        startDate: true,
        status: true,
        title: true,
        trashedAt: true,
        updatedAt: true,
      },
      ...(trash ? { context: WITH_TRASHED, sort: '-trashedAt' } : {}),
      where: trash
        ? { and: [inScope, { trashedAt: { exists: true } }] }
        : { and: [inScope, { archived: { not_equals: true } }] },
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

  // Cover images: the file's address, so rows and cards show them without another request each.
  const coverIds = [
    ...new Set(
      tasks.docs.map((task) => relId(task.cover)).filter((x): x is number => typeof x === 'number'),
    ),
  ]
  const covers = new Map<number, string>()
  if (coverIds.length) {
    const media = await payload.find({
      collection: 'media',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { filename: true, url: true },
      where: { id: { in: coverIds } },
    })
    for (const m of media.docs) {
      const url = m.url || (m.filename ? `/api/media/file/${encodeURIComponent(m.filename)}` : null)
      if (url) covers.set(m.id, url)
    }
  }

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

  const admin = new Set<number>()
  if (roleReq)
    for (const id of projectIds) if ((await projectRole(roleReq, id)) === 'admin') admin.add(id)

  return {
    labels: labels.docs.map((l) => ({
      color: l.color,
      createdBy: relId(l.createdBy) as null | number,
      id: l.id,
      name: l.name,
    })),
    meId: user.id,
    members,
    projects: projects.docs.map((p) => ({
      avatarUrl: avatars.get(String(relId(p.avatar))) ?? null,
      color: p.color ?? null,
      id: p.id,
      name: p.name,
    })),
    tasks: tasks.docs.map((task) => {
      const items = (task.checklists ?? []).flatMap((c) => c.items ?? [])
      return {
        approvals: ids(task.approvals),
        approved: Boolean(task.approved),
        approvers: ids(task.approvers),
        assignees: ids(task.assignees),
        attachments: (task.attachments ?? []).length,
        checklist: { done: items.filter((i) => i.done).length, total: items.length },
        completed: Boolean(task.completed),
        completedAt: task.completedAt ?? null,
        completedBy: relId(task.completedBy) as null | number,
        cover: covers.get(relId(task.cover) as number) ?? null,
        createdAt: task.createdAt,
        createdBy: relId(task.createdBy) as null | number,
        dependsOn: ids(task.dependsOn),
        dueDate: task.dueDate ?? null,
        id: task.id,
        labels: ids(task.labels),
        priority: asPriority(task.priority),
        project: Number(relId(task.project)),
        startDate: task.startDate ?? task.createdAt,
        searchText: [plainText(task.description), ...items.map((i) => i.text)].join(' '),
        status: asStatus(task.status),
        title: task.title,
        updatedAt: task.updatedAt,
        ...(trash
          ? {
              canManage:
                relId(task.createdBy) === user.id || admin.has(Number(relId(task.project))),
              trashedAt: task.trashedAt ?? null,
            }
          : {}),
      }
    }),
  }
}
