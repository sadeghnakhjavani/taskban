import configPromise from '@payload-config'
import { cache } from 'react'
import { getPayload } from 'payload'

import {
  canCreateNote,
  canCreateProject,
  canCreateWorkspace,
  FREE_PLAN,
  freePlanUsage,
} from '@/access/taskban/freePlan'
import { coMemberIds, shareableIds } from '@/access/taskban/projectAccess'
import { isWorkspaceOwner, relId, type WorkspaceRole } from '@/access/taskban/roles'
import { roleInWorkspace } from '@/access/taskban/workspaceAccess'
import { userReq } from '@/lib/auth/userReq'
import { onlineIds } from '@/lib/presence'
import type { Media, Project, User, Workspace as WorkspaceDoc } from '@/payload-types'

export type Teammate = {
  avatarUrl: null | string
  id: number
  lastLoginAt: null | string
  mobile: string
  name: null | string
  /** Has the app open now (`lib/presence`). */
  online: boolean
  role: null | WorkspaceRole
  you: boolean
}

export type WorkspaceSummary = {
  color: null | string
  id: number
  logoUrl: null | string
  name: string
  role: WorkspaceRole
}

export type WorkspaceProject = {
  avatarUrl: null | string
  color: null | string
  description: null | string
  id: number
  pinned: boolean
  members: number
  memberIds: number[]
  name: string
  progressDone: number
  progressTotal: number
  /** Last edit of the project itself (not of its cards). */
  updatedAt: string
}

const toProject = (p: Project, pinned: Set<string>, avatars: Map<string, string>): WorkspaceProject => ({
  avatarUrl: avatars.get(String(relId(p.avatar))) ?? null,
  color: p.color ?? null,
  description: p.description ?? null,
  id: p.id,
  pinned: pinned.has(String(p.id)),
  members: p.members?.length ?? 0,
  memberIds: (p.members ?? []).map((m) => Number(relId(m.user))),
  name: p.name,
  progressDone: p.progressDone ?? 0,
  progressTotal: p.progressTotal ?? 0,
  updatedAt: p.updatedAt,
})

export const mediaUrl = (value: unknown) =>
  typeof value === 'object' && value ? ((value as Media).url ?? null) : null

const toSummary = (ws: WorkspaceDoc, role: WorkspaceRole): WorkspaceSummary => ({
  color: ws.color ?? null,
  id: ws.id,
  logoUrl: mediaUrl(ws.logo),
  name: ws.name,
  role,
})

/**
 * Logo URL by media id, for some projects. Looked up on their own: a deeper project read would
 * also pull in every member.
 */
export const projectAvatars = async (user: User, projects: Pick<Project, 'avatar'>[]) => {
  const ids = projects.map((p) => relId(p.avatar)).filter((id) => id !== null)
  if (!ids.length) return new Map<string, string>()
  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'media',
    depth: 0,
    overrideAccess: false,
    pagination: false,
    user,
    where: { id: { in: ids } },
  })
  return new Map(docs.flatMap((m) => (m.url ? [[String(m.id), m.url] as const] : [])))
}

/** One creation at a time per user, so parallel requests don't each make a workspace. */
const creating = new Map<number, Promise<unknown>>()
const ensureOwnWorkspace = (user: User) => {
  const running = creating.get(user.id)
  if (running) return running
  const job = (async () => {
    const payload = await getPayload({ config: configPromise })
    const { totalDocs } = await payload.count({
      collection: 'workspaces',
      overrideAccess: true,
      where: { or: [{ owner: { equals: user.id } }, { 'members.user': { equals: user.id } }] },
    })
    if (totalDocs) return
    await payload.create({
      collection: 'workspaces',
      data: { members: [], name: user.locale === 'en' ? 'My workspace' : 'میز کار من', owner: user.id },
      overrideAccess: true,
    })
  })().finally(() => creating.delete(user.id))
  creating.set(user.id, job)
  return job
}

/**
 * The workspaces the user belongs to (owned first), with their role in each. Someone left with
 * none (e.g. removed everywhere after deleting their own) gets a fresh workspace of their own.
 */
export const getMemberships = cache(async (user: User): Promise<WorkspaceSummary[]> => {
  const payload = await getPayload({ config: configPromise })
  const read = () =>
    payload.find({
      collection: 'workspaces',
      depth: 1,
      overrideAccess: false,
      pagination: false,
      sort: 'name',
      user,
    })
  let { docs } = await read()
  if (!docs.length) {
    await ensureOwnWorkspace(user)
    ;({ docs } = await read())
  }
  const order: Record<WorkspaceRole, number> = { owner: 0, workspace_member: 1 }
  return docs
    .map((ws) => toSummary(ws, roleInWorkspace(ws, user.id) ?? 'workspace_member'))
    .sort((a, b) => order[a.role] - order[b.role])
})

/** The user's role in one workspace (null: not in it). */
export const workspaceRoleOf = async (user: User, workspaceId: unknown): Promise<null | WorkspaceRole> => {
  const id = relId(workspaceId)
  if (id === null) return null
  return (await getMemberships(user)).find((w) => String(w.id) === String(id))?.role ?? null
}

/** The workspace the app shows: the user's choice if they still belong to it, else the first. */
export const getActiveWorkspace = cache(async (user: User): Promise<WorkspaceSummary> => {
  const all = await getMemberships(user)
  const chosen = relId(user.activeWorkspace)
  return all.find((w) => String(w.id) === String(chosen)) ?? all[0]
})

/**
 * What the app shell shows for a signed-in user in their active workspace, always through access
 * control (`overrideAccess: false`). Notes are personal: counted across workspaces.
 */
export const getWorkspace = cache(async (user: User) => {
  const payload = await getPayload({ config: configPromise })
  const asUser = { overrideAccess: false, user } as const
  const [workspaces, active] = await Promise.all([getMemberships(user), getActiveWorkspace(user)])
  const runsIt = isWorkspaceOwner(active.role)

  const req = await userReq(user)
  const projects = await payload.find({
    collection: 'projects',
    ...asUser,
    depth: 0,
    limit: 200,
    pagination: false,
    sort: '-updatedAt',
    where: { and: [{ workspace: { equals: active.id } }, { archived: { not_equals: true } }] },
  })
  const projectIds = projects.docs.map((p) => p.id)

  const avatars = await projectAvatars(user, projects.docs)

  const wsDoc = await payload.findByID({
    collection: 'workspaces',
    id: active.id,
    depth: 0,
    overrideAccess: true,
    select: { members: true, owner: true },
  })
  // People of this workspace; a workspace member sees only the owner and their project co-members.
  const inWorkspace = [String(relId(wsDoc.owner)), ...(wsDoc.members ?? []).map((m) => String(relId(m.user)))]
  const visible =
    active.role === 'owner' ? null : new Set([...(await coMemberIds(req)), String(relId(wsDoc.owner))])
  const peopleIds = inWorkspace.filter((id) => !visible || visible.has(id))

  const [openTasks, notes, people, usage, mayCreateProject, mayCreateNote, mayCreateWorkspace] = await Promise.all([
    projectIds.length
      ? payload.count({
          collection: 'tasks',
          ...asUser,
          where: {
            and: [
              { project: { in: projectIds } },
              { assignees: { in: [user.id] } },
              { status: { not_equals: 'done' } },
              { archived: { not_equals: true } },
            ],
          },
        })
      : { totalDocs: 0 },
    payload.count({
      collection: 'notes',
      ...asUser,
      where: { and: [{ archived: { not_equals: true } }, { trashedAt: { exists: false } }] },
    }),
    payload.find({
      collection: 'users',
      ...asUser,
      depth: 1,
      limit: 200,
      pagination: false,
      sort: '-lastLoginAt',
      where: {
        and: [{ id: { in: peopleIds } }, { kind: { not_equals: 'bot' } }, { active: { not_equals: false } }],
      },
    }),
    freePlanUsage(req, active.id),
    canCreateProject(req, active.id),
    canCreateNote(req),
    canCreateWorkspace(req),
  ])

  const adminProjectIds = new Set(
    runsIt
      ? projectIds
      : projects.docs
          .filter((p) => p.members?.some((m) => String(relId(m.user)) === String(user.id) && m.role === 'admin'))
          .map((p) => p.id),
  )

  const online = await onlineIds(payload, people.docs.map((p) => p.id))

  const teammates: Teammate[] = people.docs
    .map((person) => ({
      avatarUrl: mediaUrl(person.avatar),
      id: person.id,
      lastLoginAt: person.lastLoginAt ?? null,
      mobile: person.mobile,
      name: person.name ?? null,
      online: person.id === user.id || online.has(person.id),
      role: roleInWorkspace(wsDoc, person.id),
      you: person.id === user.id,
    }))
    // You first, then the most recently active.
    .sort((a, b) => Number(b.you) - Number(a.you))

  // The order the user pinned and arranged them in.
  const pinList = (user.pinnedProjects ?? []).map((p) => String(relId(p)))
  const pinned = new Set(pinList)
  const free = (user.plan ?? 'free') === 'free'
  return {
    active,
    adminProjects: projects.docs.filter((p) => adminProjectIds.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
    counts: {
      notes: notes.totalDocs,
      openTasks: openTasks.totalDocs,
      projects: projects.docs.length,
      teammates: Math.max(0, teammates.length - 1),
    },
    canCreateNote: mayCreateNote,
    canCreateProject: mayCreateProject,
    canCreateWorkspace: mayCreateWorkspace,
    /** Free plan: its limits and what is used (projects in this workspace, notes you own). */
    plan: free ? { limits: FREE_PLAN, usage } : null,
    // Pinned first, then the most recently updated.
    projects: projects.docs
      .map((p) => toProject(p, pinned, avatars))
      .sort(
        (a, b) =>
          Number(b.pinned) - Number(a.pinned) ||
          (a.pinned ? pinList.indexOf(String(a.id)) - pinList.indexOf(String(b.id)) : 0),
      ),
    /** owner/admin of the active workspace: runs all of its projects and its people. */
    runsWorkspace: runsIt,
    teammates,
    workspaces,
  }
})

export type Workspace = Awaited<ReturnType<typeof getWorkspace>>

export type ProjectStats = {
  /** Every task in the project, and how many are done. */
  done: number
  /** When the most recent task was completed (ISO), if any. */
  lastDoneAt: null | string
  mine: { done: number; total: number }
  total: number
}

/**
 * Task counts per project for the cards: all tasks, done tasks, the current user's share and the
 * last completion. One query (through access control), counted in memory.
 */
export const getProjectStats = cache(async (user: User, projectIds: number[]) => {
  const stats = new Map<number, ProjectStats>()
  for (const id of projectIds) stats.set(id, { done: 0, lastDoneAt: null, mine: { done: 0, total: 0 }, total: 0 })
  if (!projectIds.length) return stats

  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'tasks',
    depth: 0,
    overrideAccess: false,
    pagination: false,
    select: { assignees: true, completed: true, completedAt: true, project: true },
    user,
    where: { project: { in: projectIds } },
  })
  for (const task of docs) {
    const row = stats.get(Number(relId(task.project)))
    if (!row) continue
    const mine = (task.assignees ?? []).some((a) => String(relId(a)) === String(user.id))
    row.total += 1
    if (mine) row.mine.total += 1
    if (task.completed) {
      row.done += 1
      if (mine) row.mine.done += 1
      if (task.completedAt && (!row.lastDoneAt || task.completedAt > row.lastDoneAt)) row.lastDoneAt = task.completedAt
    }
  }
  return stats
})

export type Colleague = { avatarUrl: null | string; id: number; mobile: string; name: null | string }

/**
 * Everyone the user can share personal notes and mind maps with: the members of all their
 * workspaces and the people they already share with, without the user themself.
 */
export const getColleagues = cache(async (user: User): Promise<Colleague[]> => {
  const payload = await getPayload({ config: configPromise })
  const ids = (await shareableIds(await userReq(user))).filter((id) => id !== String(user.id))
  if (!ids.length) return []
  const { docs } = await payload.find({
    collection: 'users',
    depth: 1,
    // The ids come from `shareableIds` (the user's own workspaces and shares), wider than the
    // users collection's read access (colleagues only).
    overrideAccess: true,
    pagination: false,
    sort: 'name',
    where: { and: [{ id: { in: ids } }, { kind: { not_equals: 'bot' } }, { active: { not_equals: false } }] },
  })
  return docs.map((u) => ({ avatarUrl: mediaUrl(u.avatar), id: u.id, mobile: u.mobile, name: u.name ?? null }))
})
