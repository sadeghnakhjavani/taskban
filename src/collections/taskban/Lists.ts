import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
  type CollectionConfig,
  type PayloadRequest,
} from 'payload'

import {
  projectAdminCreate,
  projectAdminOnly,
  projectScopedRead,
} from '@/access/taskban/projectAccess'
import { relId } from '@/access/taskban/roles'
import { immutable } from '@/hooks/taskban/setCreatedBy'
import { logActivityAfterChange, logActivityAfterDelete } from '@/hooks/taskban/logActivity'
import { orderAfterLast } from '@/lib/order'

export const LAST_LIST_ERROR = 'A board keeps at least one active list.'

/** Active (not archived) lists of a project, other than `exceptId`. */
const otherActiveLists = (req: PayloadRequest, projectId: unknown, exceptId: unknown) =>
  req.payload.count({
    collection: 'lists',
    where: {
      and: [
        { project: { equals: relId(projectId) } },
        { archived: { not_equals: true } },
        { id: { not_equals: exceptId } },
      ],
    },
    overrideAccess: true,
    req,
  })

/** New lists go to the end of the board unless an order is given. */
const appendOrder: CollectionBeforeValidateHook = async ({ data, operation, req }) => {
  if (operation !== 'create' || !data || data.order || relId(data.project) === null) return data
  data.order = await orderAfterLast(req, 'lists', { project: { equals: relId(data.project) } })
  return data
}

/**
 * Every board keeps at least one active list. Which one is up to the team: the default list is an
 * ordinary list and may be renamed or archived once another one is active.
 */
const keepOneActive: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc) return data
  if (data.archived === true && !originalDoc.archived) {
    const { totalDocs } = await otherActiveLists(req, originalDoc.project, originalDoc.id)
    if (!totalDocs) throw new APIError(LAST_LIST_ERROR, 400)
  }
  return data
}

const keepOneActiveOnDelete: CollectionBeforeDeleteHook = async ({ context, id, req }) => {
  // A project being deleted takes all its lists with it.
  if (context?.projectCascade) return
  const list = await req.payload.findByID({ collection: 'lists', id, depth: 0, overrideAccess: true, req })
  if (!list || list.archived) return
  const { totalDocs } = await otherActiveLists(req, list.project, list.id)
  if (!totalDocs) throw new APIError(LAST_LIST_ERROR, 400)
}

/** Board columns. Only project admins create/edit. */
export const Lists: CollectionConfig = {
  slug: 'lists',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'project', 'archived', 'order'] },
  defaultSort: 'order',
  access: {
    read: projectScopedRead(),
    create: projectAdminCreate(),
    update: projectAdminOnly(),
    delete: projectAdminOnly(),
  },
  hooks: {
    beforeValidate: [appendOrder],
    beforeChange: [immutable('project'), keepOneActive],
    beforeDelete: [keepOneActiveOnDelete],
    afterChange: [logActivityAfterChange('list')],
    afterDelete: [logActivityAfterDelete('list')],
  },
  fields: [
    { name: 'project', type: 'relationship', relationTo: 'projects', required: true, index: true },
    { name: 'title', type: 'text', required: true, maxLength: 120 },
    { name: 'color', type: 'text' },
    { name: 'icon', type: 'text' },
    {
      name: 'order',
      type: 'text',
      required: true,
      index: true,
      admin: { description: 'Fractional index (sort in JS with plain < comparison, not DB collation)' },
    },
    { name: 'archived', type: 'checkbox', defaultValue: false, index: true },
  ],
}
