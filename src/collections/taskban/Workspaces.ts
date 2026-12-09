import { APIError, type CollectionConfig, type Endpoint, type PayloadRequest } from 'payload'

import { canCreateWorkspace } from '@/access/taskban/freePlan'
import { NONE } from '@/access/taskban/projectAccess'
import { isPanelUser, isUser, relId, userId } from '@/access/taskban/roles'
import { forgetRoles, roleInWorkspace, workspaceIdsWithRole, workspaceRole } from '@/access/taskban/workspaceAccess'
import type { Workspace } from '@/payload-types'

/** A `members` row is always a `workspace_member` (the owner lives in `owner`, never in `members`). */
export type MemberRole = 'workspace_member'

type MemberRow = { role: MemberRole; user: number }

export const memberRows = (ws: Pick<Workspace, 'members'>): MemberRow[] =>
  (ws.members ?? [])
    .map((m) => ({ role: 'workspace_member' as const, user: relId(m.user) as number }))
    .filter((m) => m.user !== null)

const loadWorkspace = async (req: PayloadRequest) => {
  const id = req.routeParams?.id as string | undefined
  if (!id) throw new APIError('Not found', 404)
  const ws = await req.payload
    .findByID({ collection: 'workspaces', id, depth: 0, overrideAccess: true, req })
    .catch(() => null)
  if (!ws) throw new APIError('Not found', 404)
  return ws
}

const saveMembers = async (req: PayloadRequest, id: number, members: MemberRow[], extra: Partial<Workspace> = {}) => {
  await req.payload.update({
    collection: 'workspaces',
    id,
    data: { ...extra, members },
    overrideAccess: true,
    context: { workspaceInvite: true, ownershipTransfer: 'owner' in extra },
    req,
  })
  forgetRoles(req)
}

/**
 * Finds the account for a mobile number, or creates a free-plan account (with its own workspace)
 * that signs in with a code later. Used when an invitation is created.
 */
export const findOrCreateUserByMobile = async (req: PayloadRequest, mobile: string) => {
  const { docs } = await req.payload.find({
    collection: 'users',
    where: { mobile: { equals: mobile } },
    overrideAccess: true,
    limit: 1,
    depth: 0,
    req,
  })
  const user = docs[0]
  if (user && (user.active === false || user.kind === 'bot')) throw new APIError('این حساب غیرفعال است.', 400)
  if (user) return { created: false, user }
  const created = await req.payload.create({
    collection: 'users',
    data: { kind: 'human', mobile, plan: 'free' },
    context: { selfRegistration: true },
    overrideAccess: true,
    req,
  })
  return { created: true, user: created }
}

/** Adds a user to a workspace as `workspace_member` (no-op for the owner or someone already in). */
export const addToWorkspace = async (req: PayloadRequest, ws: Workspace, userIdToAdd: number) => {
  if (roleInWorkspace(ws, userIdToAdd)) return
  await saveMembers(req, ws.id, [...memberRows(ws), { role: 'workspace_member', user: userIdToAdd }])
}

/** POST /api/workspaces/:id/transfer-ownership  { to: userId } — only the owner (or the panel). */
const transferOwnership: Endpoint = {
  path: '/:id/transfer-ownership',
  method: 'post',
  handler: async (req) => {
    const ws = await loadWorkspace(req)
    if ((await workspaceRole(req, ws.id)) !== 'owner') throw new APIError('Forbidden', 403)
    const body = req.json ? await req.json().catch(() => ({})) : {}
    const to = relId(body?.to)
    if (to === null) throw new APIError('`to` is required', 400)

    const rows = memberRows(ws)
    if (!rows.some((m) => String(m.user) === String(to))) throw new APIError('The new owner must be a member.', 400)
    const target = await req.payload
      .findByID({ collection: 'users', id: to, depth: 0, overrideAccess: true, req })
      .catch(() => null)
    if (!target || target.active === false || target.kind === 'bot')
      throw new APIError('Target must be an active human member', 400)

    const previous = relId(ws.owner) as number
    await saveMembers(
      req,
      ws.id,
      [...rows.filter((m) => String(m.user) !== String(to)), { role: 'workspace_member', user: previous }],
      { owner: target.id },
    )
    return Response.json({ ok: true, owner: target.id })
  },
}

/** POST /api/workspaces/:id/leave — anyone but the owner leaves a workspace. */
const leave: Endpoint = {
  path: '/:id/leave',
  method: 'post',
  handler: async (req) => {
    const uid = userId(req.user)
    if (!uid) throw new APIError('Unauthorized', 401)
    const ws = await loadWorkspace(req)
    const role = roleInWorkspace(ws, uid)
    if (!role) throw new APIError('Not found', 404)
    if (role === 'owner') throw new APIError('Transfer ownership before leaving.', 403)
    await saveMembers(req, ws.id, memberRows(ws).filter((m) => String(m.user) !== String(uid)))
    return Response.json({ ok: true })
  },
}

/**
 * A workspace (محیط کار): its own projects, tasks, radar and people. One owner (changed only by
 * transfer) who runs everything; everyone else is a `workspace_member` and sees only the projects
 * they were added to. People join only through `invitations`. Notes and mind maps are personal
 * and live outside workspaces.
 */
export const Workspaces: CollectionConfig = {
  slug: 'workspaces',
  admin: { group: 'TaskBan', useAsTitle: 'name', defaultColumns: ['name', 'owner', 'updatedAt'] },
  access: {
    read: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await workspaceIdsWithRole(req)
      return ids.length ? { id: { in: ids } } : NONE
    },
    create: ({ req }) => canCreateWorkspace(req),
    update: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await workspaceIdsWithRole(req, ['owner'])
      return ids.length ? { id: { in: ids } } : NONE
    },
    delete: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      return uid ? { owner: { equals: uid } } : false
    },
  },
  endpoints: [transferOwnership, leave],
  hooks: {
    beforeChange: [
      async ({ context, data, operation, originalDoc, req }) => {
        const uid = userId(req.user)
        if (operation === 'create') {
          // A new account's own workspace (`Users` afterChange) is made by the system, even when
          // the request belongs to whoever invited them.
          if (!context?.personalWorkspace) {
            if (req.user && !(await canCreateWorkspace(req)))
              throw new APIError('Workspace limit reached on the free plan.', 403)
            if (uid !== null) {
              data.owner = uid
              data.members = []
            }
          }
          if (relId(data.owner) === null) throw new APIError('A workspace needs an owner.', 400)
        } else if (originalDoc) {
          if (!context?.ownershipTransfer && !isPanelUser(req.user)) data.owner = originalDoc.owner
          if (Array.isArray(data.members) && req.user && !isPanelUser(req.user) && !context?.workspaceInvite) {
            const before = new Set(memberRows(originalDoc).map((m) => String(m.user)))
            const next = data.members as Array<{ role?: string; user?: unknown }>
            // People join only by invitation, never by id.
            if (next.some((m) => !before.has(String(relId(m?.user)))))
              throw new APIError('Add people with an invitation (by mobile number).', 403)
          }
        }
        // The owner is never a `members` row; one row per person.
        if (Array.isArray(data.members)) {
          const owner = String(relId(data.owner ?? originalDoc?.owner))
          const seen = new Map<string, (typeof data.members)[number]>()
          for (const row of data.members) {
            const id = relId(row?.user)
            if (id !== null && String(id) !== owner) seen.set(String(id), row)
          }
          data.members = [...seen.values()]
        }
        return data
      },
    ],
    afterChange: [
      // Someone who leaves (or is removed from) a workspace leaves its projects too, and stops
      // using it as their active workspace.
      async ({ doc, operation, previousDoc, req }) => {
        forgetRoles(req)
        if (operation !== 'update' || !previousDoc) return doc
        const now = new Set([String(relId(doc.owner)), ...memberRows(doc).map((m) => String(m.user))])
        const gone = [String(relId(previousDoc.owner)), ...memberRows(previousDoc).map((m) => String(m.user))].filter(
          (id) => !now.has(id),
        )
        if (!gone.length) return doc
        const { docs: projects } = await req.payload.find({
          collection: 'projects',
          where: { workspace: { equals: doc.id } },
          overrideAccess: true,
          pagination: false,
          depth: 0,
          select: { members: true },
          req,
        })
        for (const project of projects) {
          const rows = project.members ?? []
          const kept = rows.filter((m) => !gone.includes(String(relId(m.user))))
          if (kept.length === rows.length) continue
          await req.payload.update({
            collection: 'projects',
            id: project.id,
            data: { members: kept.map((m) => ({ role: m.role, user: relId(m.user) as number })) },
            overrideAccess: true,
            context: { projectInvite: true, skipActivity: true },
            req,
          })
        }
        await req.payload.update({
          collection: 'users',
          where: { and: [{ id: { in: gone } }, { activeWorkspace: { equals: doc.id } }] },
          data: { activeWorkspace: null },
          overrideAccess: true,
          context: { skipActivity: true },
          req,
        })
        return doc
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        const { totalDocs } = await req.payload.count({
          collection: 'projects',
          where: { workspace: { equals: id } },
          overrideAccess: true,
          req,
        })
        if (totalDocs) throw new APIError('Delete or move this workspace’s projects first.', 403)
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', required: true, maxLength: 80 },
    {
      type: 'row',
      fields: [
        { name: 'logo', type: 'upload', relationTo: 'media' },
        { name: 'avatar', type: 'upload', relationTo: 'media' },
      ],
    },
    { name: 'color', type: 'text', admin: { description: 'Hex, e.g. #6366f1' } },
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      admin: { position: 'sidebar', description: 'Changed only by transferring ownership.' },
      access: { update: ({ req }) => isPanelUser(req.user) },
    },
    {
      name: 'members',
      type: 'array',
      labels: { singular: 'Member', plural: 'Members' },
      fields: [
        { name: 'user', type: 'relationship', relationTo: 'users', required: true },
        {
          name: 'role',
          type: 'select',
          required: true,
          defaultValue: 'workspace_member',
          options: [{ label: 'Workspace member', value: 'workspace_member' }],
        },
      ],
    },
  ],
}
