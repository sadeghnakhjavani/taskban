import type { Access, PayloadRequest, Where } from 'payload'

import { isPanelUser, isUser, relId, userId, type ProjectRole } from './roles'
import { getUserWorkspaceRoles, roleInWorkspace, workspaceIdsWithRole } from './workspaceAccess'

type RoleMap = Map<string, ProjectRole>

/**
 * Map of projectId → the user's role in it: their `members` row, or `admin` in every project of a
 * workspace they own. Projects in the trash (`trashedAt`) are left out: they are reached only
 * through the owner's trash endpoints. Cached per request on `req.context`.
 * Array sub-field queries on Postgres don't bind to the same row, so we resolve in JS.
 */
export const getUserProjectRoles = async (req: PayloadRequest): Promise<RoleMap> => {
  const uid = userId(req.user)
  if (!uid) return new Map()
  const cacheKey = `__tb_projectRoles_${uid}`
  const cached = req.context?.[cacheKey] as RoleMap | undefined
  if (cached) return cached

  const adminWorkspaces = await workspaceIdsWithRole(req, ['owner'])
  const mine: Where = adminWorkspaces.length
    ? { or: [{ 'members.user': { equals: uid } }, { workspace: { in: adminWorkspaces } }] }
    : { 'members.user': { equals: uid } }
  const { docs } = await req.payload.find({
    collection: 'projects',
    where: { and: [mine, { trashedAt: { exists: false } }] },
    overrideAccess: true,
    pagination: false,
    depth: 0,
    select: { members: true, workspace: true },
    req,
  })
  const runs = new Set(adminWorkspaces)
  const map: RoleMap = new Map()
  for (const project of docs) {
    if (runs.has(String(relId(project.workspace)))) {
      map.set(String(project.id), 'admin')
      continue
    }
    const row = (project.members ?? []).find((m) => String(relId(m.user)) === String(uid))
    if (row) map.set(String(project.id), row.role === 'admin' ? 'admin' : 'project_member')
  }
  if (req.context) req.context[cacheKey] = map
  return map
}

/**
 * Effective role of the current user in a project.
 * Panel users, and the owner of the project's workspace, act as project admin.
 */
export const projectRole = async (
  req: PayloadRequest,
  projectId: unknown,
): Promise<ProjectRole | null> => {
  if (isPanelUser(req.user)) return 'admin'
  const pid = relId(projectId)
  if (pid === null) return null
  const roles = await getUserProjectRoles(req)
  return roles.get(String(pid)) ?? null
}

export const canWriteInProject = (role: ProjectRole | null) => role === 'admin' || role === 'project_member'

/** Project ids where the member has one of the given roles. */
export const projectIdsWithRole = async (
  req: PayloadRequest,
  roles: ProjectRole[] = ['admin', 'project_member'],
): Promise<string[]> => {
  const map = await getUserProjectRoles(req)
  return [...map.entries()].filter(([, r]) => roles.includes(r)).map(([id]) => id)
}

/**
 * Matches nothing. Used instead of `false` for members so that list queries return
 * an empty result rather than a 403.
 */
export const NONE: Where = { id: { exists: false } }

/** `where` for docs whose `field` points to one of `ids`; matches nothing when empty. */
export const inProjects = (ids: string[], field = 'project'): Where =>
  ids.length ? { [field]: { in: ids } } : NONE

/** Read access: panel sees all; users see docs of their projects (the workspace owner: all of it). */
export const projectScopedRead =
  (field = 'project'): Access =>
  async ({ req }) => {
    if (isPanelUser(req.user)) return true
    if (!isUser(req.user)) return false
    return inProjects(await projectIdsWithRole(req), field)
  }

/** Update/delete limited to project admins (panel: all). */
export const projectAdminOnly =
  (field = 'project'): Access =>
  async ({ req }) => {
    if (isPanelUser(req.user)) return true
    if (!isUser(req.user)) return false
    return inProjects(await projectIdsWithRole(req, ['admin']), field)
  }

/** Create limited to project admins, checked against `data.project`. */
export const projectAdminCreate =
  (field = 'project'): Access =>
  async ({ req, data }) => {
    if (isPanelUser(req.user)) return true
    if (!isUser(req.user)) return false
    if (!data) return (await projectIdsWithRole(req, ['admin'])).length > 0
    return (await projectRole(req, data[field])) === 'admin'
  }

/** Any active TaskBan user (or panel admin) may use personal tools: notes, uploads, push. */
export const canUseApp = (req: PayloadRequest): boolean => isPanelUser(req.user) || isUser(req.user)

export const userCreate: Access = ({ req }) => canUseApp(req)

/** Ids of the people who share a project with the current user (themselves included). */
export const coMemberIds = async (req: PayloadRequest): Promise<string[]> => {
  const uid = userId(req.user)
  if (!uid) return []
  const ids = new Set<string>([String(uid)])
  const projectIds = [...(await getUserProjectRoles(req)).keys()]
  if (!projectIds.length) return [...ids]
  const { docs } = await req.payload.find({
    collection: 'projects',
    where: { id: { in: projectIds } },
    overrideAccess: true,
    pagination: false,
    depth: 0,
    select: { members: true },
    req,
  })
  for (const project of docs)
    for (const row of project.members ?? []) {
      const id = relId(row.user)
      if (id !== null) ids.add(String(id))
    }
  return [...ids]
}

/**
 * The people the current user works with (themselves included): everyone in a workspace they
 * own, plus people they share a project with. A `workspace_member` sees only their project
 * co-members (and the workspace owner).
 */
export const colleagueIds = async (req: PayloadRequest): Promise<string[]> => {
  const uid = userId(req.user)
  if (!uid) return []
  const ids = new Set(await coMemberIds(req))
  const roles = [...(await getUserWorkspaceRoles(req)).entries()]
  const ownerIn = roles.filter(([, role]) => role === 'owner').map(([id]) => id)
  const memberIn = roles.filter(([, role]) => role === 'workspace_member').map(([id]) => id)
  if (memberIn.length) {
    const { docs } = await req.payload.find({
      collection: 'workspaces',
      where: { id: { in: memberIn } },
      overrideAccess: true,
      pagination: false,
      depth: 0,
      select: { owner: true },
      req,
    })
    for (const ws of docs) {
      const owner = relId(ws.owner)
      if (owner !== null) ids.add(String(owner))
    }
  }
  const staffIn = ownerIn
  if (staffIn.length) {
    const { docs } = await req.payload.find({
      collection: 'workspaces',
      where: { id: { in: staffIn } },
      overrideAccess: true,
      pagination: false,
      depth: 0,
      select: { members: true, owner: true },
      req,
    })
    for (const ws of docs) {
      const owner = relId(ws.owner)
      if (owner !== null) ids.add(String(owner))
      for (const row of ws.members ?? []) {
        const id = relId(row.user)
        if (id !== null && roleInWorkspace(ws, id)) ids.add(String(id))
      }
    }
  }
  return [...ids]
}

/**
 * Whom the user may share a personal note or mind map with: everyone they work with, plus every
 * member of every workspace they belong to (any role), plus people they already share with.
 * Anyone else can still be added by mobile number (see `setShares`).
 */
export const shareableIds = async (req: PayloadRequest): Promise<string[]> => {
  const uid = userId(req.user)
  if (!uid) return []
  const ids = new Set(await colleagueIds(req))
  const wsIds = [...(await getUserWorkspaceRoles(req)).keys()]
  if (wsIds.length) {
    const { docs } = await req.payload.find({
      collection: 'workspaces',
      where: { id: { in: wsIds } },
      overrideAccess: true,
      pagination: false,
      depth: 0,
      select: { members: true, owner: true },
      req,
    })
    for (const ws of docs) {
      const owner = relId(ws.owner)
      if (owner !== null) ids.add(String(owner))
      for (const row of ws.members ?? []) {
        const id = relId(row.user)
        if (id !== null && roleInWorkspace(ws, id)) ids.add(String(id))
      }
    }
  }
  for (const collection of ['notes', 'mindmaps'] as const) {
    const { docs } = await req.payload.find({
      collection,
      where: { and: [{ owner: { equals: uid } }, { 'shares.user': { exists: true } }] },
      overrideAccess: true,
      pagination: false,
      depth: 0,
      select: { shares: true },
      req,
    })
    for (const doc of docs)
      for (const s of doc.shares ?? []) {
        const id = relId(s.user)
        if (id !== null) ids.add(String(id))
      }
  }
  return [...ids]
}
