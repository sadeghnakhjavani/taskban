import configPromise from '@payload-config'
import { cache } from 'react'
import { getPayload } from 'payload'

import { canCreateNote, canCreateProject, FREE_PLAN, freePlanUsage } from '@/access/taskban/freePlan'
import { coMemberIds } from '@/access/taskban/projectAccess'
import { isOrgAdmin, isOrgMember, relId } from '@/access/taskban/roles'
import { userReq } from '@/lib/auth/userReq'
import type { Project, User } from '@/payload-types'

export type Teammate = {
  avatarUrl: null | string
  id: number
  lastLoginAt: null | string
  mobile: string
  name: null | string
  you: boolean
}

export type WorkspaceProject = {
  color: null | string
  id: number
  pinned: boolean
  members: number
  name: string
  progressDone: number
  progressTotal: number
}

const toProject = (p: Project, pinned: Set<string>): WorkspaceProject => ({
  color: p.color ?? null,
  id: p.id,
  pinned: pinned.has(String(p.id)),
  members: p.members?.length ?? 0,
  name: p.name,
  progressDone: p.progressDone ?? 0,
  progressTotal: p.progressTotal ?? 0,
})

/**
 * What the app shell shows for a signed-in user, always through access control (`overrideAccess:
 * false`), so a free-plan guest sees only what their invitations allow.
 */
export const getWorkspace = cache(async (user: User) => {
  const payload = await getPayload({ config: configPromise })
  const asUser = { overrideAccess: false, user } as const

  const req = await userReq(user)
  const [projects, openTasks, notes, people, org, usage, mayCreateProject, mayCreateNote] = await Promise.all([
    payload.find({
      collection: 'projects',
      ...asUser,
      depth: 0,
      limit: 100,
      pagination: false,
      sort: '-updatedAt',
      where: { archived: { not_equals: true } },
    }),
    payload.count({
      collection: 'tasks',
      ...asUser,
      where: { and: [{ assignees: { in: [user.id] } }, { completed: { not_equals: true } }] },
    }),
    payload.count({ collection: 'notes', ...asUser, where: { archived: { not_equals: true } } }),
    payload.find({
      collection: 'users',
      ...asUser,
      depth: 1,
      limit: 50,
      sort: '-lastLoginAt',
      // Teammates = staff and people you share a project with, never unrelated free-plan sign-ups
      // (org admins could read those, but they are not teammates).
      where: {
        and: [
          { kind: { not_equals: 'bot' } },
          { active: { not_equals: false } },
          { or: [{ orgRole: { not_equals: 'guest' } }, { id: { in: await coMemberIds(req) } }] },
        ],
      },
    }),
    payload.findGlobal({ slug: 'organization', depth: 0, overrideAccess: true }),
    freePlanUsage(req),
    canCreateProject(req),
    canCreateNote(req),
  ])

  const adminProjectIds = new Set(
    isOrgAdmin(user)
      ? projects.docs.map((p) => p.id)
      : projects.docs
          .filter((p) => p.members?.some((m) => String(relId(m.user)) === String(user.id) && m.role === 'admin'))
          .map((p) => p.id),
  )

  const teammates: Teammate[] = people.docs
    .map((person) => ({
      avatarUrl: typeof person.avatar === 'object' && person.avatar ? (person.avatar.url ?? null) : null,
      id: person.id,
      lastLoginAt: person.lastLoginAt ?? null,
      mobile: person.mobile,
      name: person.name ?? null,
      you: person.id === user.id,
    }))
    // You first, then the most recently active.
    .sort((a, b) => Number(b.you) - Number(a.you))

  const pinned = new Set((user.pinnedProjects ?? []).map((p) => String(relId(p))))
  const isGuest = !isOrgMember(user)
  return {
    adminProjects: projects.docs.filter((p) => adminProjectIds.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
    counts: {
      notes: notes.totalDocs,
      openTasks: openTasks.totalDocs,
      projects: projects.docs.length,
      teammates: Math.max(0, people.totalDocs - 1),
    },
    canCreateNote: mayCreateNote,
    canCreateProject: mayCreateProject,
    /** Free plan: its limits and what is used (projects you created, notes you own). */
    plan: isGuest ? { limits: FREE_PLAN, usage } : null,
    orgName: (org as { name?: string }).name || 'TaskBan',
    // Pinned first, then the most recently updated.
    projects: projects.docs
      .map((p) => toProject(p, pinned))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned)),
    teammates,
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
