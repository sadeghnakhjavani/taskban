import { APIError, type CollectionConfig, type Endpoint, type PayloadRequest, type Where } from 'payload'

import { guardMediaRefs, mediaFields } from '@/access/taskban/mediaAccess'

import { canCreateProject } from '@/access/taskban/freePlan'
import { isPanelUser, isUser, relId, userId } from '@/access/taskban/roles'
import { logActivityAfterChange } from '@/hooks/taskban/logActivity'
import { NONE, projectIdsWithRole } from '@/access/taskban/projectAccess'
import { forgetRoles, roleInWorkspace, workspaceIdsWithRole, workspaceRole } from '@/access/taskban/workspaceAccess'

/** Days a project stays in the trash before it is purged. */
export const TRASH_DAYS = 30

const ownerOf = async (req: PayloadRequest, projectId: unknown) => {
  const id = relId(projectId)
  if (id === null) throw new APIError('Not found', 404)
  const project = await req.payload
    .findByID({ collection: 'projects', id, depth: 0, overrideAccess: true, req })
    .catch(() => null)
  if (!project) throw new APIError('Not found', 404)
  if (!isPanelUser(req.user) && (await workspaceRole(req, project.workspace)) !== 'owner')
    throw new APIError('Forbidden', 403)
  return project
}

const setTrashed = async (req: PayloadRequest, id: number, trashed: boolean) => {
  await req.payload.update({
    collection: 'projects',
    id,
    data: {
      trashedAt: trashed ? new Date().toISOString() : null,
      trashedBy: trashed ? ((userId(req.user) as null | number) ?? null) : null,
    },
    overrideAccess: true,
    context: { trash: true },
    req,
  })
  forgetRoles(req)
}

/** POST /api/projects/:id/trash — the workspace owner moves a project to the trash. */
const trash: Endpoint = {
  path: '/:id/trash',
  method: 'post',
  handler: async (req) => {
    const project = await ownerOf(req, req.routeParams?.id)
    if (!project.trashedAt) await setTrashed(req, project.id, true)
    return Response.json({ ok: true })
  },
}

/** POST /api/projects/:id/restore — the workspace owner takes a project out of the trash. */
const restore: Endpoint = {
  path: '/:id/restore',
  method: 'post',
  handler: async (req) => {
    const project = await ownerOf(req, req.routeParams?.id)
    if (project.trashedAt) await setTrashed(req, project.id, false)
    return Response.json({ ok: true })
  },
}

/** Permanently deletes trashed projects older than `TRASH_DAYS` (optionally of one workspace). */
export const purgeExpiredProjects = async (req: PayloadRequest, workspaceId?: number | string) => {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const and: Where[] = [{ trashedAt: { less_than: cutoff } }]
  if (workspaceId !== undefined) and.push({ workspace: { equals: workspaceId } })
  const { docs } = await req.payload.find({
    collection: 'projects',
    where: { and },
    overrideAccess: true,
    pagination: false,
    depth: 0,
    req,
  })
  for (const doc of docs) await req.payload.delete({ collection: 'projects', id: doc.id, overrideAccess: true, req })
  return docs.length
}

/**
 * POST /api/projects/purge-expired — for a scheduler: `Authorization: Bearer $CRON_SECRET`
 * (or a panel user). Purges every project in the trash for longer than `TRASH_DAYS`.
 */
const purgeExpired: Endpoint = {
  path: '/purge-expired',
  method: 'post',
  handler: async (req) => {
    const secret = process.env.CRON_SECRET
    const auth = req.headers.get('authorization')
    if (!isPanelUser(req.user) && !(secret && auth === `Bearer ${secret}`)) throw new APIError('Unauthorized', 401)
    return Response.json({ purged: await purgeExpiredProjects(req) })
  },
}

export const Projects: CollectionConfig = {
  slug: 'projects',
  admin: {
    group: 'TaskBan',
    useAsTitle: 'name',
    defaultColumns: ['name', 'archived', 'progressDone', 'progressTotal'],
  },
  access: {
    // The workspace owner sees all its projects; others the projects they are members of.
    // Projects in the trash are reached only through the owner's trash endpoints.
    read: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await projectIdsWithRole(req)
      return ids.length ? { id: { in: ids } } : NONE
    },
    // Only the workspace's owner, within its plan (`canCreateProject`).
    create: ({ req, data }) => canCreateProject(req, data?.workspace),
    update: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await projectIdsWithRole(req, ['admin'])
      return ids.length ? { id: { in: ids } } : NONE
    },
    // Permanent deletion: the workspace owner, and only from the trash (`/trash` first).
    delete: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      const owns = await workspaceIdsWithRole(req, ['owner'])
      return owns.length ? { and: [{ workspace: { in: owns } }, { trashedAt: { exists: true } }] } : NONE
    },
  },
  endpoints: [trash, restore, purgeExpired],
  hooks: {
    // Feeds the radar (project created / renamed / members changed).
    afterChange: [logActivityAfterChange('project')],
    // Cascade: a project owns its board data and activity log.
    beforeDelete: [
      async ({ id, req }) => {
        const context = { projectCascade: true, skipActivity: true, skipProgress: true }
        for (const collection of ['comments', 'tasks', 'series', 'labels', 'activities'] as const) {
          await req.payload.delete({
            collection,
            where: { project: { equals: id } },
            overrideAccess: true,
            context,
            req,
          })
        }
      },
    ],
    beforeChange: [
      guardMediaRefs([mediaFields.avatar]),
      async ({ data, operation, originalDoc, req, context }) => {
        if (operation === 'create') {
          // New projects land in the creator's active workspace unless one is given.
          data.workspace ??= (req.user as { activeWorkspace?: unknown } | null)?.activeWorkspace ?? null
          data.workspace = relId(data.workspace)
          if (data.workspace === null) throw new APIError('A project belongs to a workspace.', 400)
          // Again here, so Local API calls made as a user (overrideAccess off or on) keep the quota.
          if (req.user && !(await canCreateProject(req, data.workspace)))
            throw new APIError('Project limit reached on the free plan.', 403)
          const uid = userId(req.user)
          data.createdBy = uid ?? null
          // The creator runs their project. People listed with it must already be in the
          // workspace (others are dropped: outsiders join only through `invitations`).
          const ws = await req.payload
            .findByID({ collection: 'workspaces', id: data.workspace, depth: 0, overrideAccess: true, req })
            .catch(() => null)
          if (!ws) throw new APIError('Workspace not found.', 400)
          const listed = (Array.isArray(data.members) ? data.members : []).filter(
            (m: { user?: unknown }) =>
              roleInWorkspace(ws, relId(m?.user)) && String(relId(m?.user)) !== String(uid),
          )
          data.members = uid !== null ? [{ role: 'admin', user: uid }, ...listed] : listed
        } else if (originalDoc) {
          data.createdBy = originalDoc.createdBy ?? null
          // The trash is changed only through `/trash` and `/restore`.
          if (!context?.trash && !isPanelUser(req.user)) {
            data.trashedAt = originalDoc.trashedAt ?? null
            data.trashedBy = originalDoc.trashedBy ?? null
          }
          // A project never changes workspace.
          data.workspace = originalDoc.workspace
          // Project admins may add people already in the workspace, change roles or remove people,
          // but never pull in strangers by id: outsiders come in with an invitation (by mobile).
          if (Array.isArray(data.members) && !isPanelUser(req.user) && !context?.projectInvite && req.user) {
            const existing = new Set((originalDoc.members ?? []).map((m: { user?: unknown }) => String(relId(m.user))))
            const added = (data.members as Array<{ user?: unknown }>).filter((m) => !existing.has(String(relId(m?.user))))
            if (added.length) {
              const ws = await req.payload
                .findByID({ collection: 'workspaces', id: relId(originalDoc.workspace) as number, depth: 0, overrideAccess: true, req })
                .catch(() => null)
              if (!ws || added.some((m) => !roleInWorkspace(ws, relId(m.user))))
                throw new APIError('Add people with an invitation (by mobile number).', 403)
            }
          }
        }
        // Progress is server-computed only.
        if (!context?.systemProgress) {
          data.progressDone = operation === 'create' ? 0 : (originalDoc?.progressDone ?? 0)
          data.progressTotal = operation === 'create' ? 0 : (originalDoc?.progressTotal ?? 0)
        }
        // Drop duplicate member rows (last one wins).
        if (Array.isArray(data.members)) {
          const seen = new Map<string, (typeof data.members)[number]>()
          for (const row of data.members) {
            const id = relId(row?.user)
            if (id !== null) seen.set(String(id), row)
          }
          data.members = [...seen.values()]
        }
        return data
      },
    ],
  },
  fields: [
    {
      name: 'workspace',
      type: 'relationship',
      relationTo: 'workspaces',
      // Always set (from the creator's active workspace); enforced in `beforeChange`.
      index: true,
      admin: { position: 'sidebar' },
    },
    { name: 'name', type: 'text', required: true },
    { name: 'avatar', type: 'upload', relationTo: 'media' },
    { name: 'description', type: 'textarea' },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { position: 'sidebar', readOnly: true },
      access: { create: () => false, update: () => false },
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
          defaultValue: 'project_member',
          options: [
            { label: 'Admin', value: 'admin' },
            { label: 'Project member', value: 'project_member' },
          ],
        },
      ],
    },
    { name: 'archived', type: 'checkbox', defaultValue: false, index: true },
    // In the trash since (purged after `TRASH_DAYS`); counts toward the free plan until purged.
    { name: 'trashedAt', type: 'date', index: true, admin: { position: 'sidebar', readOnly: true } },
    { name: 'trashedBy', type: 'relationship', relationTo: 'users', admin: { position: 'sidebar', readOnly: true } },
    {
      type: 'row',
      fields: [
        { name: 'progressDone', type: 'number', defaultValue: 0, admin: { readOnly: true } },
        { name: 'progressTotal', type: 'number', defaultValue: 0, admin: { readOnly: true } },
      ],
    },
  ],
}
