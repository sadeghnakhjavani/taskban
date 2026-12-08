import { APIError, type CollectionConfig, type Endpoint } from 'payload'

import { canCreateProject } from '@/access/taskban/freePlan'
import { isUser, isOrgAdmin, relId, userId, type ProjectRole } from '@/access/taskban/roles'
import { logActivityAfterChange } from '@/hooks/taskban/logActivity'
import { NONE, projectIdsWithRole, projectRole } from '@/access/taskban/projectAccess'
import { normalizeIranMobile } from '@/lib/mobile/normalize'

export const DEFAULT_LIST_TITLE = { en: 'To-do', fa: 'برای انجام' } as const

const INVITE_ROLES: ProjectRole[] = ['admin', 'member', 'viewer']

/**
 * POST /api/projects/:id/invite  { mobile, role? } — the org owner/admin or a project admin adds
 * someone by mobile. A number with no account gets a free-plan `guest` account that signs in with
 * a code later; registering is free, project access comes only from an invitation.
 */
const invite: Endpoint = {
  path: '/:id/invite',
  method: 'post',
  handler: async (req) => {
    const projectId = req.routeParams?.id
    if (!isUser(req.user) && !isOrgAdmin(req.user)) throw new APIError('Unauthorized', 401)
    if ((await projectRole(req, projectId)) !== 'admin') throw new APIError('Forbidden', 403)

    const body = req.json ? await req.json().catch(() => ({})) : {}
    const mobile = normalizeIranMobile(body?.mobile)
    if (!mobile) throw new APIError('شماره موبایل معتبر نیست.', 400)
    const role: ProjectRole = INVITE_ROLES.includes(body?.role) ? body.role : 'member'

    const project = await req.payload.findByID({
      collection: 'projects',
      id: projectId as string,
      overrideAccess: true,
      depth: 0,
      req,
    })
    if (!project) throw new APIError('Not found', 404)

    const { docs } = await req.payload.find({
      collection: 'users',
      where: { mobile: { equals: mobile } },
      overrideAccess: true,
      limit: 1,
      depth: 0,
      req,
    })
    let user = docs[0]
    if (user && (user.active === false || user.kind === 'bot'))
      throw new APIError('این حساب غیرفعال است.', 400)
    const created = !user
    user ??= await req.payload.create({
      collection: 'users',
      data: { kind: 'human', mobile, orgRole: 'guest' },
      context: { selfRegistration: true },
      overrideAccess: true,
      req,
    })

    const members = (project.members ?? []).filter((m) => String(relId(m.user)) !== String(user.id))
    await req.payload.update({
      collection: 'projects',
      id: project.id,
      data: { members: [...members.map((m) => ({ role: m.role, user: relId(m.user) as number })), { role, user: user.id }] },
      overrideAccess: true,
      context: { projectInvite: true },
      req,
    })
    return Response.json({ created, member: { id: user.id, mobile: user.mobile, name: user.name ?? null, role } })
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
    read: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await projectIdsWithRole(req)
      return ids.length ? { id: { in: ids } } : NONE
    },
    // Org owner/admin; a free-plan user may create one project of their own (`FREE_PLAN`).
    create: ({ req }) => canCreateProject(req),
    update: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await projectIdsWithRole(req, ['admin'])
      return ids.length ? { id: { in: ids } } : NONE
    },
    // Org owner/admin, or whoever created the project (e.g. a free-plan user's own project).
    delete: ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      const uid = userId(req.user)
      return uid ? { createdBy: { equals: uid } } : false
    },
  },
  endpoints: [invite],
  hooks: {
    // Feeds monitoring (project created / renamed / members changed).
    afterChange: [
      logActivityAfterChange('project'),
      // Every board starts with one list; it is an ordinary list (rename or archive it freely, as
      // long as one list stays active).
      async ({ context, doc, operation, req }) => {
        // A copied project brings its own lists (`copyProject`).
        if (operation !== 'create' || context?.skipDefaultList) return doc
        const locale = (req.user as { locale?: string } | null)?.locale === 'en' ? 'en' : 'fa'
        await req.payload.create({
          collection: 'lists',
          data: { project: doc.id, title: DEFAULT_LIST_TITLE[locale], order: 'a0' },
          overrideAccess: true,
          req,
        })
        return doc
      },
    ],
    // Cascade: a project owns its board data and activity log.
    beforeDelete: [
      async ({ id, req }) => {
        const context = { projectCascade: true, skipActivity: true, skipProgress: true }
        for (const collection of ['comments', 'tasks', 'labels', 'lists', 'calendar-events', 'activities'] as const) {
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
      async ({ data, operation, originalDoc, req, context }) => {
        if (operation === 'create') {
          // Again here, so Local API calls made as a user (overrideAccess off or on) keep the quota.
          if (req.user && !(await canCreateProject(req)))
            throw new APIError('Project limit reached on the free plan.', 403)
          const uid = userId(req.user)
          data.createdBy = uid ?? null
          // The creator runs their project, alone: others join only by invitation (`/invite`).
          if (uid !== null && !isOrgAdmin(req.user)) data.members = [{ role: 'admin', user: uid }]
        } else if (originalDoc) {
          data.createdBy = originalDoc.createdBy ?? null
          // Project admins may change roles or remove people, but not add anyone directly:
          // that would let anyone who signs up pull strangers in and read their mobiles.
          if (Array.isArray(data.members) && !isOrgAdmin(req.user) && !context?.projectInvite && req.user) {
            const existing = new Set((originalDoc.members ?? []).map((m: { user?: unknown }) => String(relId(m.user))))
            if (data.members.some((m: { user?: unknown }) => !existing.has(String(relId(m?.user)))))
              throw new APIError('Add people with an invitation (by mobile number).', 403)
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
    { name: 'name', type: 'text', required: true },
    { name: 'avatar', type: 'upload', relationTo: 'media' },
    { name: 'color', type: 'text', admin: { description: 'Hex, e.g. #3b82f6' } },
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
          defaultValue: 'member',
          options: [
            { label: 'Admin', value: 'admin' },
            { label: 'Member', value: 'member' },
            { label: 'Viewer', value: 'viewer' },
          ],
        },
      ],
    },
    { name: 'archived', type: 'checkbox', defaultValue: false, index: true },
    {
      type: 'row',
      fields: [
        { name: 'progressDone', type: 'number', defaultValue: 0, admin: { readOnly: true } },
        { name: 'progressTotal', type: 'number', defaultValue: 0, admin: { readOnly: true } },
      ],
    },
  ],
}
