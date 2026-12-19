import {
  type Access,
  APIError,
  type CollectionAfterDeleteHook,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeValidateHook,
  type CollectionConfig,
  type Where,
} from 'payload'

import { guardMediaRefs, mediaFields } from '@/access/taskban/mediaAccess'

import { isUser, isPanelUser, userId, relId, sameId } from '@/access/taskban/roles'
import {
  canWriteInProject,
  NONE,
  projectIdsWithRole,
  projectRole,
  projectScopedRead,
} from '@/access/taskban/projectAccess'
import { guardAttachments, taskApproval, TASK_STATUSES } from '@/hooks/taskban/taskApproval'
import {
  computeTaskProgress,
  projectProgressAfterChange,
  projectProgressAfterDelete,
  recomputeProjectProgress,
} from '@/hooks/taskban/computeTaskProgress'
import { immutable, setCreatedBy } from '@/hooks/taskban/setCreatedBy'
import { logActivityAfterChange, logActivityAfterDelete } from '@/hooks/taskban/logActivity'
import { dropUnusedMedia } from '@/hooks/taskban/dropUnusedMedia'
import { orderAfterLast, orderBeforeFirst } from '@/lib/order'
import { occurrenceFields, seriesAfterApproval, seriesAfterDelete } from '@/hooks/taskban/seriesHooks'

/**
 * Cards in the trash (`trashedAt`) are out of every list, count and form: reads and edits leave
 * them out unless the call asks for them with `context: { trashedTasks: true }` (the trash list).
 * They come back or go for good only through the trash actions (`taskTrashActions.ts`).
 */
const liveOnly =
  (access: Access): Access =>
  async (args) => {
    const base = await access(args)
    if (base === false || isPanelUser(args.req.user) || args.req.context?.trashedTasks) return base
    const live: Where = { trashedAt: { exists: false } }
    return base === true ? live : { and: [base, live] }
  }

/** Only the card's creator or a project admin moves it to the trash or back (as for deleting). */
const guardTrash: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation === 'create') {
    delete data.trashedAt
    return data
  }
  // No user: the server itself (a script, the purge); a panel admin may too.
  if (data.trashedAt === undefined || !originalDoc || !req.user || isPanelUser(req.user)) return data
  // Every update carries the field; only a real change (in or out of the trash) is checked.
  const at = (value: unknown) => (value ? new Date(value as string).getTime() : null)
  if (at(data.trashedAt) === at(originalDoc.trashedAt)) return data
  const mine = sameId(originalDoc.createdBy, userId(req.user))
  const admin = (await projectRole(req, originalDoc.project)) === 'admin'
  if (!mine && !admin) throw new APIError('Only the card’s creator or a project admin can trash it.', 403)
  return data
}

/** New cards go to the top of their status column unless an order is given. */
const appendOrder: CollectionBeforeValidateHook = async ({ data, operation, req }) => {
  if (operation !== 'create' || !data || data.order || relId(data.project) === null) return data
  data.order = await orderBeforeFirst(req, 'tasks', {
    and: [{ project: { equals: relId(data.project) } }, { status: { equals: data.status ?? 'todo' } }],
  })
  return data
}

/**
 * Pinned cards head their column, in their own manual order. A pin or unpin without a new order
 * places the card at the end of its column's pins, or at the top of the unpinned cards.
 */
const placePin: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !data || !originalDoc || typeof data.pinned !== 'boolean') return data
  if (data.pinned === Boolean(originalDoc.pinned)) return data
  if (data.order && data.order !== originalDoc.order) return data
  const where: Where = {
    and: [
      { project: { equals: relId(data.project ?? originalDoc.project) } },
      { status: { equals: data.status ?? originalDoc.status } },
      { pinned: data.pinned ? { equals: true } : { not_equals: true } },
      { id: { not_equals: originalDoc.id } },
    ],
  }
  data.order = data.pinned
    ? await orderAfterLast(req, 'tasks', where)
    : await orderBeforeFirst(req, 'tasks', where)
  return data
}

/** labels ∈ project; assignees and approvers ∈ project members. */
const taskIntegrity: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const projectId = relId(data.project ?? originalDoc?.project)
  if (projectId === null) return data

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

  const assigneeIds = [...((data.assignees ?? []) as unknown[]), ...((data.approvers ?? []) as unknown[])]
    .map(relId)
    .filter((x) => x !== null)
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
      throw new APIError('Assignees and approvers must be project members.', 400)
    }
  }
  return data
}

/**
 * `dependsOn` (cards that must finish first): cards of the same project, never the card itself,
 * and no loops (A after B after … after A).
 */
const taskDependencies: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (data.dependsOn === undefined) return data
  const selfId = originalDoc?.id === undefined ? null : Number(originalDoc.id)
  const ids = [
    ...new Set(
      ((data.dependsOn ?? []) as unknown[])
        .map(relId)
        .filter((x) => x !== null)
        .map(Number),
    ),
  ].filter((id) => id !== selfId)
  data.dependsOn = ids
  if (!ids.length) return data

  const projectId = relId(data.project ?? originalDoc?.project)
  const { totalDocs } = await req.payload.count({
    collection: 'tasks',
    overrideAccess: true,
    req,
    where: { and: [{ id: { in: ids } }, { project: { equals: projectId } }] },
  })
  if (totalDocs !== ids.length) throw new APIError('Dependencies must be cards of the same project.', 400)

  // A new card has nothing depending on it yet; an existing one must not be reachable from its
  // own dependencies.
  if (selfId === null) return data
  const seen = new Set<number>()
  let frontier = ids
  while (frontier.length) {
    const { docs } = await req.payload.find({
      collection: 'tasks',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      select: { dependsOn: true },
      where: { id: { in: frontier } },
    })
    const next: number[] = []
    for (const doc of docs)
      for (const raw of doc.dependsOn ?? []) {
        const id = Number(relId(raw))
        if (id === selfId) throw new APIError('These dependencies would make a loop.', 400)
        if (!seen.has(id)) {
          seen.add(id)
          next.push(id)
        }
      }
    frontier = next
  }
  return data
}

/**
 * Display names for attachments, `{ [mediaId]: name }`. Kept per card so renaming needs no write
 * access to the shared media library; names for files no longer attached are dropped.
 */
const cleanAttachmentNames: CollectionBeforeChangeHook = ({ data }) => {
  // A cover must be one of the attachments (taking the file off the card takes the cover too).
  if (data && data.attachments !== undefined && data.cover) {
    const attached = new Set(((data.attachments ?? []) as unknown[]).map((a) => String(relId(a))))
    if (!attached.has(String(relId(data.cover)))) data.cover = null
  }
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

const deleteAttachments: CollectionAfterDeleteHook = async ({ doc, req }) => {
  await dropUnusedMedia(req, ((doc?.attachments ?? []) as unknown[]).map(relId).filter((x) => x !== null))
}

/** A file taken off a card is removed from the media library too, unless something else uses it. */
const deleteRemovedAttachments: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  if (operation !== 'update') return doc
  const now = new Set(((doc?.attachments ?? []) as unknown[]).map((x) => String(relId(x))))
  const removed = ((previousDoc?.attachments ?? []) as unknown[])
    .map(relId)
    .filter((x): x is number | string => x !== null && !now.has(String(x)))
  if (removed.length) await dropUnusedMedia(req, removed)
  return doc
}

export const Tasks: CollectionConfig = {
  slug: 'tasks',
  admin: {
    group: 'TaskBan',
    useAsTitle: 'title',
    defaultColumns: ['title', 'project', 'status', 'priority', 'dueDate', 'approved'],
  },
  defaultSort: 'order',
  // One record per occurrence of a series (the engine relies on it when runs overlap).
  indexes: [{ fields: ['series', 'occurrenceAt'], unique: true }],
  access: {
    read: liveOnly(projectScopedRead()),
    // Every project member creates and edits tasks (approvers and file removal are guarded in hooks).
    create: async ({ req, data }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      if (!data) return (await projectIdsWithRole(req)).length > 0
      return canWriteInProject(await projectRole(req, data.project))
    },
    update: liveOnly(projectScopedRead()),
    // The task's creator (while still in the project) or a project admin.
    delete: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      if (!uid) return false
      const adminIds = await projectIdsWithRole(req, ['admin'])
      const memberIds = await projectIdsWithRole(req, ['project_member'])
      const or: Where[] = []
      if (adminIds.length) or.push({ project: { in: adminIds } })
      if (memberIds.length) or.push({ and: [{ project: { in: memberIds } }, { createdBy: { equals: uid } }] })
      return or.length ? { or } : NONE
    },
  },
  hooks: {
    beforeValidate: [appendOrder],
    beforeChange: [
      // A card's project changes only through `moveTask` (which checks both projects).
      (args) => (args.context?.moveProject ? args.data : immutable('project')(args)),
      setCreatedBy('createdBy'),
      guardTrash,
      placePin,
      taskIntegrity,
      taskDependencies,
      guardAttachments,
      guardMediaRefs([mediaFields.attachments, mediaFields.cover]),
      cleanAttachmentNames,
      taskApproval,
      computeTaskProgress,
    ],
    afterChange: [
      deleteRemovedAttachments,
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
      seriesAfterApproval,
    ],
    // A card's comments (and their files) go with it.
    beforeDelete: [
      async ({ context, id, req }) => {
        if (context?.projectCascade) return
        await req.payload.delete({
          collection: 'comments',
          context: { skipActivity: true },
          overrideAccess: true,
          req,
          where: { task: { equals: id } },
        })
      },
    ],
    afterDelete: [projectProgressAfterDelete, deleteAttachments, logActivityAfterDelete('task'), seriesAfterDelete],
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
        {
          name: 'status',
          type: 'select',
          required: true,
          defaultValue: 'todo',
          index: true,
          options: TASK_STATUSES.map((value) => ({ label: value, value })),
        },
      ],
    },
    { name: 'title', type: 'text', required: true },
    { name: 'description', type: 'richText' },
    { name: 'labels', type: 'relationship', relationTo: 'labels', hasMany: true },
    { name: 'attachments', type: 'upload', relationTo: 'media', hasMany: true },
    { name: 'attachmentNames', type: 'json', admin: { hidden: true } },
    // The image (one of the attachments) shown at the top of the card on the board.
    { name: 'cover', type: 'upload', relationTo: 'media' },
    {
      type: 'row',
      fields: [
        {
          // When work on the card starts (the Gantt bar's left end). Never empty: it is the
          // moment the card was made unless someone picks another. An explicit null resets it to
          // the creation time; a missing value keeps the start the card had.
          name: 'startDate',
          type: 'date',
          index: true,
          hooks: {
            beforeChange: [
              ({ originalDoc, value }) =>
                value ||
                (value === null ? undefined : originalDoc?.startDate) ||
                originalDoc?.createdAt ||
                new Date().toISOString(),
            ],
          },
        },
        { name: 'dueDate', type: 'date', index: true },
        {
          // How hard the work is; empty until someone sets it.
          name: 'difficulty',
          type: 'select',
          options: [
            { label: 'Easy', value: 'easy' },
            { label: 'Medium', value: 'medium' },
            { label: 'Hard', value: 'hard' },
          ],
        },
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
    // Who approves the work (default: the assignees) and who already ticked approval.
    { name: 'approvers', type: 'relationship', relationTo: 'users', hasMany: true, index: true },
    { name: 'approvals', type: 'relationship', relationTo: 'users', hasMany: true },
    {
      // Cards that must finish before this one starts (Gantt arrows); see `taskDependencies`.
      name: 'dependsOn',
      type: 'relationship',
      relationTo: 'tasks',
      hasMany: true,
    },
    { name: 'approved', type: 'checkbox', defaultValue: false, index: true, admin: { readOnly: true } },
    {
      type: 'row',
      fields: [
        // Mirrors `status === 'done'` (server-set).
        { name: 'completed', type: 'checkbox', defaultValue: false, index: true, admin: { readOnly: true } },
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
    /** Pinned to the top of its board column (shared by everyone in the project). */
    { name: 'pinned', type: 'checkbox', defaultValue: false, index: true },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { readOnly: true, position: 'sidebar' },
    },
    { name: 'archived', type: 'checkbox', defaultValue: false, index: true },
    /** In the trash since (deleted for good after `PERSONAL_TRASH_DAYS`); see `guardTrash`. */
    { name: 'trashedAt', type: 'date', index: true, admin: { position: 'sidebar' } },
    // An occurrence of a repeating task (src/lib/series.ts); approved on its own.
    ...occurrenceFields,
    {
      type: 'row',
      fields: [
        { name: 'progressDone', type: 'number', defaultValue: 0, admin: { readOnly: true } },
        { name: 'progressTotal', type: 'number', defaultValue: 1, admin: { readOnly: true } },
      ],
    },
  ],
}
