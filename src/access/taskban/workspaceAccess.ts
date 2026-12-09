import type { PayloadRequest } from 'payload'

import { isPanelUser, relId, userId, type WorkspaceRole } from './roles'

type RoleMap = Map<string, WorkspaceRole>

type WorkspaceLike = {
  members?: null | Array<{ role?: null | string; user?: unknown }>
  owner?: unknown
}

/** The role of `uid` in one workspace doc: its `owner`, else their `members` row. */
export const roleInWorkspace = (ws: WorkspaceLike, uid: unknown): null | WorkspaceRole => {
  if (uid === null || uid === undefined) return null
  if (String(relId(ws.owner)) === String(uid)) return 'owner'
  const row = (ws.members ?? []).find((m) => String(relId(m.user)) === String(uid))
  return row ? 'workspace_member' : null
}

/** Map of workspaceId → the current user's role in it. Cached per request on `req.context`. */
export const getUserWorkspaceRoles = async (req: PayloadRequest): Promise<RoleMap> => {
  const uid = userId(req.user)
  if (!uid) return new Map()
  const cacheKey = `__tb_workspaceRoles_${uid}`
  const cached = req.context?.[cacheKey] as RoleMap | undefined
  if (cached) return cached

  const { docs } = await req.payload.find({
    collection: 'workspaces',
    where: { or: [{ owner: { equals: uid } }, { 'members.user': { equals: uid } }] },
    overrideAccess: true,
    pagination: false,
    depth: 0,
    select: { members: true, owner: true },
    req,
  })
  const map: RoleMap = new Map()
  for (const ws of docs) {
    const role = roleInWorkspace(ws, uid)
    if (role) map.set(String(ws.id), role)
  }
  if (req.context) req.context[cacheKey] = map
  return map
}

/** The current user's role in a workspace (panel users: owner). */
export const workspaceRole = async (req: PayloadRequest, workspaceId: unknown): Promise<null | WorkspaceRole> => {
  if (isPanelUser(req.user)) return 'owner'
  const id = relId(workspaceId)
  if (id === null) return null
  return (await getUserWorkspaceRoles(req)).get(String(id)) ?? null
}

export const workspaceIdsWithRole = async (
  req: PayloadRequest,
  roles: WorkspaceRole[] = ['owner', 'workspace_member'],
): Promise<string[]> =>
  [...(await getUserWorkspaceRoles(req)).entries()].filter(([, r]) => roles.includes(r)).map(([id]) => id)

/** Drop the per-request role caches (after changing memberships inside one request). */
export const forgetRoles = (req: PayloadRequest) => {
  if (!req.context) return
  for (const key of Object.keys(req.context))
    if (key.startsWith('__tb_workspaceRoles_') || key.startsWith('__tb_projectRoles_')) delete req.context[key]
}
