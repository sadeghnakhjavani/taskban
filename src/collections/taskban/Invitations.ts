import { APIError, type CollectionConfig, type Endpoint, type PayloadRequest, type Where } from 'payload'

import { NONE, projectRole } from '@/access/taskban/projectAccess'
import { isPanelUser, isUser, PROJECT_ROLES, relId, sameId, userId, type ProjectRole } from '@/access/taskban/roles'
import { forgetRoles, roleInWorkspace, workspaceIdsWithRole, workspaceRole } from '@/access/taskban/workspaceAccess'
import { normalizeIranMobile } from '@/lib/mobile/normalize'
import type { Invitation } from '@/payload-types'

import { addToWorkspace, findOrCreateUserByMobile } from './Workspaces'

export const INVITATION_STATUSES = [
  'pending_owner',
  'pending_invitee',
  'accepted',
  'rejected',
  'cancelled',
  'expired',
] as const
export type InvitationStatus = (typeof INVITATION_STATUSES)[number]

const OPEN: InvitationStatus[] = ['pending_owner', 'pending_invitee']
const VALID_DAYS = 14

const body = async (req: PayloadRequest) => (req.json ? await req.json().catch(() => ({})) : {})

const notify = async (req: PayloadRequest, recipient: unknown, type: string, inv: Pick<Invitation, 'id'>) => {
  const id = relId(recipient)
  if (id === null) return
  await req.payload.create({
    collection: 'notifications',
    data: { recipient: id as number, type, data: { invitation: inv.id } },
    overrideAccess: true,
    req,
  })
}

const load = async (req: PayloadRequest) => {
  const id = req.routeParams?.id as string | undefined
  if (!id) throw new APIError('Not found', 404)
  const inv = await req.payload
    .findByID({ collection: 'invitations', id, depth: 0, overrideAccess: true, req })
    .catch(() => null)
  if (!inv) throw new APIError('Not found', 404)
  if (OPEN.includes(inv.status as InvitationStatus) && inv.expiresAt && new Date(inv.expiresAt) < new Date()) {
    await setStatus(req, inv.id, 'expired')
    throw new APIError('This invitation has expired.', 410)
  }
  return inv
}

const setStatus = (req: PayloadRequest, id: number, status: InvitationStatus) =>
  req.payload.update({
    collection: 'invitations',
    id,
    data: { status, respondedAt: new Date().toISOString() },
    overrideAccess: true,
    req,
  })

/**
 * POST /api/invitations/send  { mobile, workspace?, project?, role? }
 * - With `project`: a project admin (or the workspace owner) invites to that project.
 * - Without: the workspace owner invites to `workspace` (the active one by default).
 * Outsiders invited by a project admin wait for the owner (`pending_owner`); everyone else goes
 * straight to the invitee (`pending_invitee`), who accepts or rejects.
 */
const send: Endpoint = {
  path: '/send',
  method: 'post',
  handler: async (req) => {
    if (!isUser(req.user) && !isPanelUser(req.user)) throw new APIError('Unauthorized', 401)
    const input = await body(req)
    const mobile = normalizeIranMobile(input?.mobile)
    if (!mobile) throw new APIError('شماره موبایل معتبر نیست.', 400)

    const projectId = relId(input?.project)
    let workspaceId = relId(input?.workspace ?? (req.user as { activeWorkspace?: unknown }).activeWorkspace)
    let role: ProjectRole | null = null
    if (projectId !== null) {
      if ((await projectRole(req, projectId)) !== 'admin') throw new APIError('Forbidden', 403)
      const project = await req.payload.findByID({ collection: 'projects', id: projectId, depth: 0, overrideAccess: true, req })
      workspaceId = relId(project.workspace)
      // Project admins (and the owner) may invite as admin or member.
      role = PROJECT_ROLES.includes(input?.role) ? input.role : 'project_member'
    } else if ((await workspaceRole(req, workspaceId)) !== 'owner') throw new APIError('Forbidden', 403)
    if (workspaceId === null) throw new APIError('Workspace not found.', 400)

    const ws = await req.payload.findByID({ collection: 'workspaces', id: workspaceId, depth: 0, overrideAccess: true, req })
    const { created, user } = await findOrCreateUserByMobile(req, mobile)
    const inWorkspace = roleInWorkspace(ws, user.id)
    if (projectId === null && inWorkspace) throw new APIError('Already in this workspace.', 409)
    if (projectId !== null) {
      const project = await req.payload.findByID({ collection: 'projects', id: projectId, depth: 0, overrideAccess: true, req })
      if ((project.members ?? []).some((m) => sameId(m.user, user.id))) throw new APIError('Already in this project.', 409)
    }

    const { docs: open } = await req.payload.find({
      collection: 'invitations',
      where: {
        and: [
          { user: { equals: user.id } },
          { workspace: { equals: workspaceId } },
          projectId === null ? { project: { exists: false } } : { project: { equals: projectId } },
          { status: { in: OPEN } },
        ],
      },
      limit: 1,
      overrideAccess: true,
      req,
    })
    if (open[0]) throw new APIError('An invitation is already pending.', 409)

    const byOwner = isPanelUser(req.user) || (await workspaceRole(req, workspaceId)) === 'owner'
    const status: InvitationStatus = byOwner || inWorkspace ? 'pending_invitee' : 'pending_owner'
    const inv = await req.payload.create({
      collection: 'invitations',
      data: {
        workspace: workspaceId as number,
        project: (projectId as number) ?? null,
        user: user.id,
        mobile,
        projectRole: role,
        invitedBy: (userId(req.user) as number) ?? null,
        status,
        expiresAt: new Date(Date.now() + VALID_DAYS * 24 * 60 * 60 * 1000).toISOString(),
      },
      overrideAccess: true,
      req,
    })
    await notify(req, status === 'pending_owner' ? ws.owner : user.id, `invitation.${status}`, inv)
    return Response.json({ created, invitation: { id: inv.id, status } })
  },
}

/** POST /api/invitations/:id/approve — the workspace owner lets an admin's invitation through. */
const approve: Endpoint = {
  path: '/:id/approve',
  method: 'post',
  handler: async (req) => {
    const inv = await load(req)
    if (!isPanelUser(req.user) && (await workspaceRole(req, inv.workspace)) !== 'owner') throw new APIError('Forbidden', 403)
    if (inv.status !== 'pending_owner') throw new APIError('Not waiting for approval.', 409)
    await setStatus(req, inv.id, 'pending_invitee')
    await notify(req, inv.user, 'invitation.pending_invitee', inv)
    return Response.json({ ok: true })
  },
}

/** POST /api/invitations/:id/accept — the invitee joins the workspace (and the project). */
const accept: Endpoint = {
  path: '/:id/accept',
  method: 'post',
  handler: async (req) => {
    const inv = await load(req)
    if (!sameId(inv.user, userId(req.user))) throw new APIError('Forbidden', 403)
    if (inv.status !== 'pending_invitee') throw new APIError('This invitation is not open.', 409)
    const ws = await req.payload.findByID({ collection: 'workspaces', id: relId(inv.workspace) as number, depth: 0, overrideAccess: true, req })
    const uid = relId(inv.user) as number
    await addToWorkspace(req, ws, uid)
    const projectId = relId(inv.project)
    if (projectId !== null) {
      const project = await req.payload
        .findByID({ collection: 'projects', id: projectId, depth: 0, overrideAccess: true, req })
        .catch(() => null)
      if (project && !project.trashedAt) {
        const rows = (project.members ?? [])
          .filter((m) => !sameId(m.user, uid))
          .map((m) => ({ role: m.role, user: relId(m.user) as number }))
        await req.payload.update({
          collection: 'projects',
          id: project.id,
          data: { members: [...rows, { role: (inv.projectRole as ProjectRole) ?? 'project_member', user: uid }] },
          overrideAccess: true,
          context: { projectInvite: true },
          req,
        })
      }
    }
    forgetRoles(req)
    await setStatus(req, inv.id, 'accepted')
    await notify(req, inv.invitedBy, 'invitation.accepted', inv)
    return Response.json({ ok: true, workspace: relId(inv.workspace), project: projectId })
  },
}

/** POST /api/invitations/:id/reject — the invitee declines. */
const reject: Endpoint = {
  path: '/:id/reject',
  method: 'post',
  handler: async (req) => {
    const inv = await load(req)
    if (!sameId(inv.user, userId(req.user))) throw new APIError('Forbidden', 403)
    if (inv.status !== 'pending_invitee') throw new APIError('This invitation is not open.', 409)
    await setStatus(req, inv.id, 'rejected')
    await notify(req, inv.invitedBy, 'invitation.rejected', inv)
    return Response.json({ ok: true })
  },
}

/** POST /api/invitations/:id/cancel — whoever sent it, or the workspace owner (also: deny). */
const cancel: Endpoint = {
  path: '/:id/cancel',
  method: 'post',
  handler: async (req) => {
    const inv = await load(req)
    const owner = isPanelUser(req.user) || (await workspaceRole(req, inv.workspace)) === 'owner'
    if (!owner && !sameId(inv.invitedBy, userId(req.user))) throw new APIError('Forbidden', 403)
    if (!OPEN.includes(inv.status as InvitationStatus)) throw new APIError('This invitation is not open.', 409)
    await setStatus(req, inv.id, 'cancelled')
    return Response.json({ ok: true })
  },
}

/**
 * Invitations to a workspace (optionally straight into one project). Created and moved along
 * only through the endpoints above; readable by the invitee, the sender and the workspace owner.
 */
export const Invitations: CollectionConfig = {
  slug: 'invitations',
  admin: { group: 'TaskBan', defaultColumns: ['mobile', 'workspace', 'project', 'status', 'createdAt'] },
  defaultSort: '-createdAt',
  access: {
    read: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      if (!uid) return false
      const owns = await workspaceIdsWithRole(req, ['owner'])
      const or: Where[] = [{ user: { equals: uid } }, { invitedBy: { equals: uid } }]
      if (owns.length) or.push({ workspace: { in: owns } })
      return { or }
    },
    create: ({ req }) => isPanelUser(req.user),
    update: ({ req }) => isPanelUser(req.user),
    delete: ({ req }) => (isPanelUser(req.user) ? true : NONE),
  },
  endpoints: [send, approve, accept, reject, cancel],
  fields: [
    { name: 'workspace', type: 'relationship', relationTo: 'workspaces', required: true, index: true },
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'mobile', type: 'text', required: true },
    {
      name: 'projectRole',
      type: 'select',
      options: PROJECT_ROLES.map((value) => ({ label: value, value })),
    },
    { name: 'invitedBy', type: 'relationship', relationTo: 'users', index: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      index: true,
      defaultValue: 'pending_invitee',
      options: INVITATION_STATUSES.map((value) => ({ label: value, value })),
    },
    { name: 'expiresAt', type: 'date' },
    { name: 'respondedAt', type: 'date' },
  ],
}
