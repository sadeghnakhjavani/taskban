'use server'

import configPromise from '@payload-config'
import { generateKeyBetween } from 'fractional-indexing'
import { revalidatePath } from 'next/cache'
import { getPayload, type Payload } from 'payload'

import { isOrgAdmin, relId, sameId } from '@/access/taskban/roles'
import type { BoardLabel, BoardMember } from '@/components/board/CardDialog'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { byOrder } from '@/lib/order'
import type { Project, User } from '@/payload-types'

type Role = 'admin' | 'member' | 'viewer'

export type CardList = { color: null | string; id: number; title: string }
export type CardDestination = { color: null | string; id: number; lists: CardList[]; name: string }

/** Everything the card form needs to open a card outside its board (e.g. from a task list). */
export type CardContext = {
  canEdit: boolean
  canTick: boolean
  labels: BoardLabel[]
  list: CardList
  meId: number
  members: BoardMember[]
  projectId: number
  taskId: number
}

const roleIn = (user: User, project: Pick<Project, 'members'>): null | Role =>
  isOrgAdmin(user)
    ? 'admin'
    : ((project.members?.find((m) => sameId(m.user, user.id))?.role as Role | undefined) ?? null)

const canWrite = (role: null | Role) => role === 'admin' || role === 'member'

const memberIdsOf = (project: Pick<Project, 'members'>) =>
  (project.members ?? [])
    .map((m) => relId(m.user))
    .filter((x): x is number => typeof x === 'number')

const appendKey = async (payload: Payload, listId: number) => {
  const { docs } = await payload.find({
    collection: 'tasks',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { order: true },
    where: { list: { equals: listId } },
  })
  const last = docs.sort(byOrder).at(-1)?.order
  try {
    return generateKeyBetween(last || null, null)
  } catch {
    return `${last}V`
  }
}

/** Loads a card's project context, read as the signed-in user (null when they cannot see it). */
export async function cardContext(taskId: number): Promise<CardContext | null> {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(taskId)) return null
  const payload = await getPayload({ config: configPromise })
  const asUser = { overrideAccess: false, user } as const

  const task = await payload
    .findByID({
      collection: 'tasks',
      depth: 0,
      id: taskId,
      select: { assignees: true, list: true, project: true },
      ...asUser,
    })
    .catch(() => null)
  if (!task) return null
  const projectId = Number(relId(task.project))
  const [project, list] = await Promise.all([
    payload
      .findByID({ collection: 'projects', depth: 0, id: projectId, ...asUser })
      .catch(() => null),
    payload
      .findByID({ collection: 'lists', depth: 0, id: Number(relId(task.list)), ...asUser })
      .catch(() => null),
  ])
  if (!project || !list) return null

  const memberIds = memberIdsOf(project)
  const [labels, people] = await Promise.all([
    payload.find({
      collection: 'labels',
      depth: 0,
      pagination: false,
      where: { project: { equals: projectId } },
      ...asUser,
    }),
    memberIds.length
      ? payload.find({
          collection: 'users',
          depth: 1,
          overrideAccess: true,
          pagination: false,
          select: { avatar: true, mobile: true, name: true },
          where: { id: { in: memberIds } },
        })
      : { docs: [] },
  ])

  const role = roleIn(user, project)
  const assigned = (task.assignees ?? []).some((a) => sameId(a, user.id))
  return {
    // Same rule as the board and the server: project admins, or members on cards assigned to them.
    canEdit: role === 'admin' || (role === 'member' && assigned),
    canTick: assigned,
    labels: labels.docs.map((l) => ({
      color: l.color,
      createdBy: relId(l.createdBy) as null | number,
      id: l.id,
      name: l.name,
    })),
    list: { color: list.color ?? null, id: list.id, title: list.title },
    meId: user.id,
    members: people.docs.map((u) => ({
      avatarUrl: typeof u.avatar === 'object' && u.avatar ? (u.avatar.url ?? null) : null,
      display: u.name?.trim() || u.mobile,
      id: u.id,
      name: u.name?.trim() || null,
    })),
    projectId,
    taskId,
  }
}

/** Projects the user may put cards in (admin or member), each with its active lists. */
export async function cardDestinations(): Promise<CardDestination[]> {
  const user = await getCurrentUser()
  if (!user) return []
  const payload = await getPayload({ config: configPromise })
  const asUser = { overrideAccess: false, user } as const

  const projects = await payload.find({
    collection: 'projects',
    depth: 0,
    pagination: false,
    sort: 'name',
    ...asUser,
  })
  const writable = projects.docs.filter((p) => canWrite(roleIn(user, p)))
  if (!writable.length) return []
  const lists = await payload.find({
    collection: 'lists',
    depth: 0,
    pagination: false,
    where: {
      and: [{ project: { in: writable.map((p) => p.id) } }, { archived: { not_equals: true } }],
    },
    ...asUser,
  })
  const sorted = lists.docs.sort(byOrder)
  return writable.map((p) => ({
    color: p.color ?? null,
    id: p.id,
    lists: sorted
      .filter((l) => sameId(l.project, p.id))
      .map((l) => ({ color: l.color ?? null, id: l.id, title: l.title })),
    name: p.name,
  }))
}

/**
 * Moves a card to another list, in its own project or another one. The user must be able to edit
 * the card and to add cards in the target project. Across projects, labels follow by name (others
 * are dropped), assignees stay only if they are members there, and comments move with the card.
 */
export async function moveTask(
  taskId: number,
  projectId: number,
  listId: number,
): Promise<{ error?: string }> {
  const user = await getCurrentUser()
  if (!user || ![taskId, projectId, listId].every(Number.isInteger))
    return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  const { t } = await getI18n()
  const asUser = { overrideAccess: false, user } as const

  const task = await payload
    .findByID({ collection: 'tasks', depth: 0, id: taskId, ...asUser })
    .catch(() => null)
  if (!task) return { error: t('common.error') }
  const [source, target, list] = await Promise.all([
    payload
      .findByID({ collection: 'projects', depth: 0, id: Number(relId(task.project)), ...asUser })
      .catch(() => null),
    payload
      .findByID({ collection: 'projects', depth: 0, id: projectId, ...asUser })
      .catch(() => null),
    payload.findByID({ collection: 'lists', depth: 0, id: listId, ...asUser }).catch(() => null),
  ])
  if (!source || !target || !list || !sameId(list.project, projectId) || list.archived)
    return { error: t('card.move.failed') }

  const sourceRole = roleIn(user, source)
  const assigned = (task.assignees ?? []).some((a) => sameId(a, user.id))
  const canEditCard = sourceRole === 'admin' || (sourceRole === 'member' && assigned)
  if (!canEditCard || !canWrite(roleIn(user, target))) return { error: t('card.move.notAllowed') }
  if (sameId(task.list, listId)) return {}

  const order = await appendKey(payload, listId)
  try {
    if (sameId(task.project, projectId)) {
      await payload.update({
        collection: 'tasks',
        data: { list: listId, order },
        id: taskId,
        ...asUser,
      })
    } else {
      // Labels are per project: keep those the target has under the same name.
      const oldIds = (task.labels ?? []).map(relId).filter((x) => x !== null)
      const [oldLabels, newLabels] = await Promise.all([
        // No `in: []` query: a card without labels has nothing to carry over.
        oldIds.length
          ? payload.find({
              collection: 'labels',
              depth: 0,
              overrideAccess: true,
              pagination: false,
              where: { id: { in: oldIds } },
            })
          : { docs: [] as { id: number; name: string }[] },
        payload.find({
          collection: 'labels',
          depth: 0,
          overrideAccess: true,
          pagination: false,
          where: { project: { equals: projectId } },
        }),
      ])
      const byName = new Map(newLabels.docs.map((l) => [l.name.trim().toLowerCase(), l.id]))
      const labels = oldLabels.docs
        .map((l) => byName.get(l.name.trim().toLowerCase()))
        .filter((x): x is number => typeof x === 'number')
      const members = new Set(memberIdsOf(target).map(String))
      const assignees = (task.assignees ?? [])
        .map(relId)
        .filter((id) => id !== null && members.has(String(id))) as number[]

      const context = { moveProject: true }
      await payload.update({
        collection: 'tasks',
        context,
        data: { assignees, labels, list: listId, order, project: projectId },
        id: taskId,
        overrideAccess: true,
        user,
      })
      await payload.update({
        collection: 'comments',
        context: { ...context, skipActivity: true },
        data: { project: projectId, task: taskId },
        overrideAccess: true,
        where: { task: { equals: taskId } },
      })
    }
  } catch (err) {
    return { error: err instanceof Error && err.message ? err.message : t('card.move.failed') }
  }
  revalidatePath('/', 'layout')
  return {}
}
