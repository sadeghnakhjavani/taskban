import type { Access, PayloadRequest, Where } from 'payload'

import { isOrgAdmin, isOrgMember, isPanelUser, isUser, relId, userId, type ProjectRole } from './roles'

type RoleMap = Map<string, ProjectRole>

/**
 * Map of projectId → the member's role in it. Cached per request on `req.context`.
 * Array sub-field queries on Postgres don't bind to the same row, so we resolve in JS.
 */
export const getUserProjectRoles = async (req: PayloadRequest): Promise<RoleMap> => {
  const uid = userId(req.user)
  if (!uid) return new Map()
  const cacheKey = `__tb_projectRoles_${uid}`
  const cached = req.context?.[cacheKey] as RoleMap | undefined
  if (cached) return cached

  const { docs } = await req.payload.find({
    collection: 'projects',
    where: { 'members.user': { equals: uid } },
    overrideAccess: true,
    pagination: false,
    depth: 0,
    select: { members: true },
    req,
  })
  const map: RoleMap = new Map()
  for (const project of docs) {
    const row = (project.members ?? []).find((m) => String(relId(m.user)) === String(uid))
    if (row) map.set(String(project.id), (row.role ?? 'member') as ProjectRole)
  }
  if (req.context) req.context[cacheKey] = map
  return map
}

/**
 * Effective role of the current user in a project.
 * Panel users and org owner/admin act as project admin.
 */
export const projectRole = async (
  req: PayloadRequest,
  projectId: unknown,
): Promise<ProjectRole | null> => {
  if (isOrgAdmin(req.user)) return 'admin'
  const pid = relId(projectId)
  if (pid === null) return null
  const roles = await getUserProjectRoles(req)
  return roles.get(String(pid)) ?? null
}

export const canWriteInProject = (role: ProjectRole | null) => role === 'admin' || role === 'member'

/** Project ids where the member has one of the given roles. */
export const projectIdsWithRole = async (
  req: PayloadRequest,
  roles: ProjectRole[] = ['admin', 'member', 'viewer'],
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

/** Read access: org admins/panel see all; members see docs of their projects. */
export const projectScopedRead =
  (field = 'project'): Access =>
  async ({ req }) => {
    if (isOrgAdmin(req.user)) return true
    if (!isUser(req.user)) return false
    return inProjects(await projectIdsWithRole(req), field)
  }

/** Update/delete limited to project admins (org admins/panel: all). */
export const projectAdminOnly =
  (field = 'project'): Access =>
  async ({ req }) => {
    if (isOrgAdmin(req.user)) return true
    if (!isUser(req.user)) return false
    return inProjects(await projectIdsWithRole(req, ['admin']), field)
  }

/** Create limited to project admins, checked against `data.project`. */
export const projectAdminCreate =
  (field = 'project'): Access =>
  async ({ req, data }) => {
    if (isOrgAdmin(req.user)) return true
    if (!isUser(req.user)) return false
    if (!data) return (await projectIdsWithRole(req, ['admin'])).length > 0
    return (await projectRole(req, data[field])) === 'admin'
  }

/**
 * Free plan rule: a `guest` may use the workspace (notes, uploads, push) only once invited to at
 * least one project. Org staff and panel admins always may.
 */
export const canUseWorkspace = async (req: PayloadRequest): Promise<boolean> => {
  if (isPanelUser(req.user) || isOrgMember(req.user)) return true
  if (!isUser(req.user)) return false
  return (await getUserProjectRoles(req)).size > 0
}

export const workspaceCreate: Access = ({ req }) => canUseWorkspace(req)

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
