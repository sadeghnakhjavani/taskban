'use server'

import configPromise from '@payload-config'
import { generateKeyBetween } from 'fractional-indexing'
import { revalidatePath } from 'next/cache'
import { getPayload, type Payload } from 'payload'

import { isWorkspaceOwner, relId, sameId, type ProjectRole } from '@/access/taskban/roles'
import { asStatus, type TaskStatus } from '@/components/board/status'
import type { BoardLabel, BoardMember } from '@/components/board/CardDialog'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { getActiveWorkspace, mediaUrl, workspaceRoleOf } from '@/lib/workspace'
import { byOrder } from '@/lib/order'
import type { Project, User } from '@/payload-types'

type Role = ProjectRole

export type CardDestination = { avatarUrl: null | string; id: number; name: string }

/** Everything the card form needs to open a card outside its board (e.g. from a task list). */
export type CardContext = {
  canEdit: boolean
  isAdmin: boolean
  labels: BoardLabel[]
  meId: number
  members: BoardMember[]
  projectId: number
  status: TaskStatus
  taskId: number
}

/** The user's role in a project: `admin` for its workspace's owner, else their row. */
const roleIn = async (user: User, project: Pick<Project, 'members' | 'workspace'>): Promise<null | Role> =>
  isWorkspaceOwner(await workspaceRoleOf(user, project.workspace))
    ? 'admin'
    : ((project.members?.find((m) => sameId(m.user, user.id))?.role as Role | undefined) ?? null)

const canWrite = (role: null | Role) => role === 'admin' || role === 'project_member'

const memberIdsOf = (project: Pick<Project, 'members'>) =>
  (project.members ?? [])
    .map((m) => relId(m.user))
    .filter((x): x is number => typeof x === 'number')

const appendKey = async (payload: Payload, projectId: number, status: TaskStatus) => {
  const { docs } = await payload.find({
    collection: 'tasks',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { order: true },
    where: { and: [{ project: { equals: projectId } }, { status: { equals: status } }] },
  })
  const last = docs.sort(byOrder).at(-1)?.order
  try {
    return generateKeyBetween(last || null, null)
  } catch {
    return `${last}V`
  }
}

export type ProjectCard = { dependsOn: number[]; id: number; status: TaskStatus; title: string }

/**
 * The project's cards (not archived) for the dependency picker, read as the signed-in user, with
 * their own dependencies so the picker can leave out choices that would make a loop.
 */
export async function projectCards(projectId: number): Promise<ProjectCard[]> {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(projectId)) return []
  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'tasks',
    depth: 0,
    overrideAccess: false,
    pagination: false,
    select: { dependsOn: true, status: true, title: true },
    sort: 'title',
    user,
    where: { and: [{ project: { equals: projectId } }, { archived: { not_equals: true } }] },
  })
  return docs.map((d) => ({
    dependsOn: (d.dependsOn ?? []).map(relId).filter((x): x is number => typeof x === 'number'),
    id: d.id,
    status: asStatus(d.status),
    title: d.title,
  }))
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
      select: { project: true, status: true },
      ...asUser,
    })
    .catch(() => null)
  if (!task) return null
  const projectId = Number(relId(task.project))
  const project = await payload
    .findByID({ collection: 'projects', depth: 0, id: projectId, ...asUser })
    .catch(() => null)
  if (!project) return null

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

  const role = await roleIn(user, project)
  return {
    // Every project member edits cards (approvers and file removal are checked per field).
    canEdit: canWrite(role),
    isAdmin: role === 'admin',
    labels: labels.docs.map((l) => ({
      color: l.color,
      createdBy: relId(l.createdBy) as null | number,
      id: l.id,
      name: l.name,
    })),
    meId: user.id,
    members: people.docs.map((u) => ({
      avatarUrl: typeof u.avatar === 'object' && u.avatar ? (u.avatar.url ?? null) : null,
      display: u.name?.trim() || u.mobile,
      id: u.id,
      name: u.name?.trim() || null,
    })),
    projectId,
    status: asStatus(task.status),
    taskId,
  }
}

/** Projects of the active workspace the user may put cards in. Cards never leave their workspace. */
export async function cardDestinations(): Promise<CardDestination[]> {
  const user = await getCurrentUser()
  if (!user) return []
  const payload = await getPayload({ config: configPromise })
  const asUser = { overrideAccess: false, user } as const

  const active = await getActiveWorkspace(user)
  const projects = await payload.find({
    collection: 'projects',
    depth: 1,
    pagination: false,
    sort: 'name',
    where: { workspace: { equals: active.id } },
    ...asUser,
  })
  const roles = await Promise.all(projects.docs.map((p) => roleIn(user, p)))
  return projects.docs
    .filter((_, i) => canWrite(roles[i]))
    .map((p) => ({ avatarUrl: mediaUrl(p.avatar), id: p.id, name: p.name }))
}

/**
 * Moves a card to another project of the same workspace, keeping its status (at the end of that
 * column). Only the card's creator or a project admin may move it out, into a project where they
 * can add cards. Labels follow by name (others are dropped), assignees and approvers stay only if
 * they are members there, and comments move with the card.
 */
export async function moveTask(taskId: number, projectId: number): Promise<{ error?: string }> {
  const user = await getCurrentUser()
  if (!user || ![taskId, projectId].every(Number.isInteger)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  const { t } = await getI18n()
  const asUser = { overrideAccess: false, user } as const

  const task = await payload
    .findByID({ collection: 'tasks', depth: 0, id: taskId, ...asUser })
    .catch(() => null)
  if (!task) return { error: t('common.error') }
  if (sameId(task.project, projectId)) return {}
  const [source, target] = await Promise.all([
    payload
      .findByID({ collection: 'projects', depth: 0, id: Number(relId(task.project)), ...asUser })
      .catch(() => null),
    payload
      .findByID({ collection: 'projects', depth: 0, id: projectId, ...asUser })
      .catch(() => null),
  ])
  if (!source || !target) return { error: t('card.move.failed') }
  if (!sameId(source.workspace, target.workspace)) return { error: t('card.move.notAllowed') }

  const sourceRole = await roleIn(user, source)
  const mayMoveOut = sourceRole === 'admin' || (canWrite(sourceRole) && sameId(task.createdBy, user.id))
  if (!mayMoveOut || !canWrite(await roleIn(user, target))) return { error: t('card.move.notAllowed') }

  const status = asStatus(task.status)
  const order = await appendKey(payload, projectId, status)
  try {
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
    const keep = (list: unknown) =>
      ((Array.isArray(list) ? list : []) as unknown[])
        .map(relId)
        .filter((id) => id !== null && members.has(String(id))) as number[]
    const assignees = keep(task.assignees)
    const approvers = keep(task.approvers)
    // A done card that lost every assignee and approver goes back to to-do.
    const nextStatus = status === 'done' && !assignees.length && !approvers.length ? 'todo' : status

    const context = { moveProject: true }
    await payload.update({
      collection: 'tasks',
      context,
      // Dependencies are per project: the card leaves its own behind.
      data: { approvers, assignees, dependsOn: [], labels, order, project: projectId, status: nextStatus },
      id: taskId,
      overrideAccess: true,
      user,
    })
    // …and the cards it leaves stop waiting for it.
    const waiting = await payload.find({
      collection: 'tasks',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { dependsOn: true },
      where: { dependsOn: { in: [taskId] } },
    })
    for (const other of waiting.docs)
      await payload.update({
        collection: 'tasks',
        context: { skipActivity: true },
        data: { dependsOn: (other.dependsOn ?? []).map(relId).filter((id) => !sameId(id, taskId)) as number[] },
        id: other.id,
        overrideAccess: true,
      })
    await payload.update({
      collection: 'comments',
      context: { ...context, skipActivity: true },
      data: { project: projectId, task: taskId },
      overrideAccess: true,
      where: { task: { equals: taskId } },
    })
  } catch (err) {
    return { error: err instanceof Error && err.message ? err.message : t('card.move.failed') }
  }
  revalidatePath('/', 'layout')
  return {}
}

/**
 * Renames (`name`) or removes (`name === null`) a file on a card. The task's hooks decide:
 * the card's creator, its assignees and project admins may; a removed, unused file is deleted.
 */
export async function updateTaskFile(
  taskId: number,
  fileId: number,
  name: null | string,
): Promise<{ error?: string; ok?: boolean }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(taskId) || !Number.isInteger(fileId)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  try {
    const task = await payload.findByID({ collection: 'tasks', id: taskId, depth: 0, overrideAccess: false, user })
    const names = { ...((task.attachmentNames ?? {}) as Record<string, string>) }
    const attachments = (task.attachments ?? []).map(relId).filter((x): x is number => typeof x === 'number')
    if (!attachments.includes(fileId)) return { error: t('common.error') }
    if (name === null) delete names[String(fileId)]
    else {
      const trimmed = name.trim().slice(0, 200)
      if (!trimmed) return { error: t('common.error') }
      names[String(fileId)] = trimmed
    }
    await payload.update({
      collection: 'tasks',
      id: taskId,
      data: {
        attachmentNames: names,
        attachments: name === null ? attachments.filter((x) => x !== fileId) : attachments,
      },
      overrideAccess: false,
      user,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return { error: /forbidden|not allowed|creator|assignee/i.test(message) ? t('project.files.notAllowed') : t('common.error') }
  }
  revalidatePath(`/projects`, 'layout')
  return { ok: true }
}
