import type { PayloadRequest } from 'payload'

import { isFreePlan, isPanelUser, isUser, isWorkspaceOwner, relId, userId } from './roles'
import { workspaceRole } from './workspaceAccess'

/**
 * What a free-plan account may have: one workspace of its own holding one project (full control
 * inside it), and a few personal notes. Workspaces of a paid (`pro`) owner have no project limit.
 */
export const FREE_PLAN = { notes: 3, projects: 1, workspaces: 1 } as const

const ownedNotes = async (req: PayloadRequest) => {
  const uid = userId(req.user)
  if (!uid) return 0
  const { totalDocs } = await req.payload.count({
    collection: 'notes',
    overrideAccess: true,
    req,
    where: { owner: { equals: uid } },
  })
  return totalDocs
}

const ownedWorkspaces = async (req: PayloadRequest) => {
  const uid = userId(req.user)
  if (!uid) return 0
  const { totalDocs } = await req.payload.count({
    collection: 'workspaces',
    overrideAccess: true,
    req,
    where: { owner: { equals: uid } },
  })
  return totalDocs
}

/** Projects in a workspace, against its owner's plan. */
const workspaceProjectRoom = async (req: PayloadRequest, workspaceId: number | string) => {
  const ws = await req.payload
    .findByID({ collection: 'workspaces', id: workspaceId, depth: 1, overrideAccess: true, req, select: { owner: true } })
    .catch(() => null)
  if (!ws) return { limit: 0, used: 0 }
  const owner = typeof ws.owner === 'object' ? ws.owner : null
  const free = !owner || (owner.plan ?? 'free') === 'free'
  if (!free) return { limit: Infinity, used: 0 }
  const { totalDocs } = await req.payload.count({
    collection: 'projects',
    overrideAccess: true,
    req,
    where: { workspace: { equals: workspaceId } },
  })
  return { limit: FREE_PLAN.projects, used: totalDocs }
}

/**
 * Projects: only the workspace's owner, while the workspace has room (a free-plan owner's
 * workspace holds `FREE_PLAN.projects`; projects in the trash still count). Without a workspace
 * id: the user's active one.
 */
export const canCreateProject = async (req: PayloadRequest, workspaceId?: unknown): Promise<boolean> => {
  if (isPanelUser(req.user)) return true
  if (!isUser(req.user)) return false
  const ws = relId(workspaceId ?? (req.user as { activeWorkspace?: unknown }).activeWorkspace)
  if (ws === null) return false
  if (!isWorkspaceOwner(await workspaceRole(req, ws))) return false
  const room = await workspaceProjectRoom(req, ws)
  return room.used < room.limit
}

/** Notes: paid users unlimited; a free-plan user up to the quota. */
export const canCreateNote = async (req: PayloadRequest): Promise<boolean> => {
  if (isPanelUser(req.user)) return true
  if (!isUser(req.user)) return false
  if (!isFreePlan(req.user)) return true
  return (await ownedNotes(req)) < FREE_PLAN.notes
}

/** New workspaces: paid users any number; a free-plan user owns at most `FREE_PLAN.workspaces`. */
export const canCreateWorkspace = async (req: PayloadRequest): Promise<boolean> => {
  if (isPanelUser(req.user)) return true
  if (!isUser(req.user)) return false
  if (!isFreePlan(req.user)) return true
  return (await ownedWorkspaces(req)) < FREE_PLAN.workspaces
}

/** Usage against the free plan, for the UI (projects: in the active workspace). */
export const freePlanUsage = async (req: PayloadRequest, workspaceId: null | number | string) => ({
  notes: await ownedNotes(req),
  projects: workspaceId === null ? 0 : (await workspaceProjectRoom(req, workspaceId)).used,
})
