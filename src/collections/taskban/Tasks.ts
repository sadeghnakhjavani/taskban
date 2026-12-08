import {
  APIError,
  type CollectionAfterDeleteHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeValidateHook,
  type CollectionConfig,
  type Where,
} from 'payload'

import { isUser, isOrgAdmin, userId, relId, sameId } from '@/access/taskban/roles'
import {
  canWriteInProject,
  NONE,
  projectIdsWithRole,
  projectRole,
  projectScopedRead,
} from '@/access/taskban/projectAccess'
import { guardCompletion } from '@/hooks/taskban/guardCompletion'
import {
  computeTaskProgress,
  projectProgressAfterChange,
  projectProgressAfterDelete,
  recomputeProjectProgress,
} from '@/hooks/taskban/computeTaskProgress'
import { immutable, setCreatedBy } from '@/hooks/taskban/setCreatedBy'
import { logActivityAfterChange, logActivityAfterDelete } from '@/hooks/taskban/logActivity'
import { orderAfterLast } from '@/lib/order'

/** New cards go to the end of their list unless an order is given. */
const appendOrder: CollectionBeforeValidateHook = async ({ data, operation, req }) => {
  if (operation !== 'create' || !data || data.order || relId(data.list) === null) return data
  data.order = await orderAfterLast(req, 'tasks', { list: { equals: relId(data.list) } })
  return data
}

/** list ∈ project, labels ∈ project, assignees ∈ project members. */
const taskIntegrity: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  const projectId = relId(data.project)
  if (projectId === null) return data

  const listId = relId(data.list)
  if (listId !== null) {
    const list = await req.payload.findByID({
      collection: 'lists',
      id: listId,
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (!sameId(list?.project, projectId))
      throw new APIError('List does not belong to project.', 400)
    // Archived lists are closed: no new cards in them, none moved into them.
    if (list.archived && (operation === 'create' || !sameId(originalDoc?.list, listId)))
      throw new APIError('This list is archived.', 400)
  }

  const labelIds = ((data.labels ?? []) as unknown[]).map(relId).filter((x) => x !== null)
  if (labelIds.length) {
    const { totalDocs } = await req.payload.count({
      collection: 'labels',
      where: { and: [{ id: { in: labelIds } }, { project: { equals: projectId } }] },
      overrideAccess: true,
      req,
    })
    if (totalDocs !== new Set(labelIds.map(String)).size) {
      throw new APIError('Label does not belong to project.', 400)
    }
  }

  const assigneeIds = ((data.assignees ?? []) as unknown[]).map(relId).filter((x) => x !== null)
  if (assigneeIds.length) {
    const project = await req.payload.findByID({
      collection: 'projects',
      id: projectId,
      depth: 0,
      overrideAccess: true,
      select: { members: true },
      req,
    })
    const memberIds = new Set((project?.members ?? []).map((m) => String(relId(m.user))))
    if (assigneeIds.some((id) => !memberIds.has(String(id)))) {
      throw new APIError('Assignees must be project members.', 400)
    }
  }
  return data
}

/**
 * Display names for attachments, `{ [mediaId]: name }`. Kept per card so renaming needs no write
 * access to the shared media library; names for files no longer attached are dropped.
 */
const cleanAttachmentNames: CollectionBeforeChangeHook = ({ data }) => {
  if (!data || data.attachmentNames === undefined) return data
  const raw = data.attachmentNames
  const attached = new Set(((data.attachments ?? []) as unknown[]).map((a) => String(relId(a))))
  const names: Record<string, string> = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value !== 'string' || (data.attachments !== undefined && !attached.has(id)))
        continue
      const name = value.trim().slice(0, 120)
      if (name) names[id] = name
    }
  }
  data.attachmentNames = Object.keys(names).length ? names : null
  return data
}

/**
 * A deleted card takes its attachments with it: each file is removed from the media library
 * unless another card, a user or a project still uses it.
 */
const deleteAttachments: CollectionAfterDeleteHook = async ({ doc, req }) => {
  const ids = ((doc?.attachments ?? []) as unknown[]).map(relId).filter((x) => x !== null)
  for (const id of new Set(ids)) {
    const used = await Promise.all([
      req.payload.count({
        collection: 'tasks',
        overrideAccess: true,
        req,
        where: { attachments: { in: [id] } },
      }),
      req.payload.count({
        collection: 'users',
        overrideAccess: true,
        req,
        where: { avatar: { equals: id } },
      }),
      req.payload.count({
        collection: 'projects',
        overrideAccess: true,
        req,
        where: { avatar: { equals: id } },
      }),
    ])
    if (used.some((r) => r.totalDocs > 0)) continue
    try {
      await req.payload.delete({ collection: 'media', id, overrideAccess: true, req })
    } catch (err) {
      // A missing file must not undo the card's deletion.
      req.payload.logger.warn({ err, id, msg: 'Could not delete attachment of a deleted task' })
    }
  }
}

export const Tasks: CollectionConfig = {
  slug: 'tasks',
  admin: {
    group: 'TaskBan',
    useAsTitle: 'title',
    defaultColumns: ['title', 'project', 'list', 'priority', 'dueDate', 'completed'],
  },
  defaultSort: 'order',
  access: {
    read: projectScopedRead(),
    // Any project member except viewers.
    create: async ({ req, data }) => {
      if (isOrgAdmin(req.user)) return true
      if (!isUser(req.user)) return false
      if (!data) return (await projectIdsWithRole(req, ['admin', 'member'])).length > 0
      return canWriteInProject(await projectRole(req, data.project))
    },
    // Project admins, or assignees (non-viewer).
    update: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      const uid = userId(req.user)
      if (!uid) return false
      const adminIds = await projectIdsWithRole(req, ['admin'])
      const writeIds = await projectIdsWithRole(req, ['member'])
      const or: Where[] = []
      if (adminIds.length) or.push({ project: { in: adminIds } })
      if (writeIds.length)
        or.push({ and: [{ project: { in: writeIds } }, { assignees: { in: [uid] } }] })
      return or.length ? { or } : NONE
    },
    // Only the card's creator, while still able to write in the project. Assignees and project
    // admins cannot delete someone else's card; the org admin can, from the panel.
    delete: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      const uid = userId(req.user)
      if (!uid) return false
      const writeIds = await projectIdsWithRole(req, ['admin', 'member'])
      if (!writeIds.length) return NONE
      return { and: [{ project: { in: writeIds } }, { createdBy: { equals: uid } }] }
    },
  },
  hooks: {
    beforeValidate: [appendOrder],
    beforeChange: [
      // A card's project changes only through `moveTask` (which checks both projects).
      (args) => (args.context?.moveProject ? args.data : immutable('project')(args)),
      setCreatedBy('createdBy'),
      taskIntegrity,
      cleanAttachmentNames,
      guardCompletion,
      computeTaskProgress,
    ],
    afterChange: [
      projectProgressAfterChange,
      // A card moved to another project leaves its old project's progress behind too.
      async ({ doc, operation, previousDoc, req }) => {
        if (
          operation === 'update' &&
          relId(previousDoc?.project) !== null &&
          !sameId(previousDoc.project, relId(doc.project))
        )
          await recomputeProjectProgress(req, previousDoc.project)
        return doc
      },
      logActivityAfterChange('task'),
    ],
    afterDelete: [projectProgressAfterDelete, deleteAttachments, logActivityAfterDelete('task')],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'project',
          type: 'relationship',
          relationTo: 'projects',
          required: true,
          index: true,
        },
        { name: 'list', type: 'relationship', relationTo: 'lists', required: true, index: true },
      ],
    },
    { name: 'title', type: 'text', required: true },
    { name: 'description', type: 'richText' },
    { name: 'labels', type: 'relationship', relationTo: 'labels', hasMany: true },
    { name: 'attachments', type: 'upload', relationTo: 'media', hasMany: true },
    { name: 'attachmentNames', type: 'json', admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'dueDate', type: 'date', index: true },
        {
          name: 'priority',
          type: 'select',
          defaultValue: 'medium',
          options: [
            { label: 'Urgent', value: 'urgent' },
            { label: 'High', value: 'high' },
            { label: 'Medium', value: 'medium' },
            { label: 'Low', value: 'low' },
          ],
        },
      ],
    },
    { name: 'assignees', type: 'relationship', relationTo: 'users', hasMany: true, index: true },
    {
      type: 'row',
      fields: [
        { name: 'completed', type: 'checkbox', defaultValue: false, index: true },
        { name: 'completedAt', type: 'date', admin: { readOnly: true } },
        {
          name: 'completedBy',
          type: 'relationship',
          relationTo: 'users',
          admin: { readOnly: true },
        },
      ],
    },
    {
      name: 'checklists',
      type: 'array',
      fields: [
        { name: 'title', type: 'text', required: true },
        {
          name: 'items',
          type: 'array',
          fields: [
            { name: 'text', type: 'text', required: true },
            { name: 'done', type: 'checkbox', defaultValue: false },
            {
              name: 'doneBy',
              type: 'relationship',
              relationTo: 'users',
              admin: { readOnly: true },
            },
            { name: 'doneAt', type: 'date', admin: { readOnly: true } },
          ],
        },
      ],
    },
    { name: 'order', type: 'text', required: true, index: true },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { readOnly: true, position: 'sidebar' },
    },
    { name: 'archived', type: 'checkbox', defaultValue: false, index: true },
    {
      type: 'row',
      fields: [
        { name: 'progressDone', type: 'number', defaultValue: 0, admin: { readOnly: true } },
        { name: 'progressTotal', type: 'number', defaultValue: 1, admin: { readOnly: true } },
      ],
    },
  ],
}
