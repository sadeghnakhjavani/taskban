import {
  APIError,
  type CollectionBeforeValidateHook,
  type CollectionConfig,
  type Where,
} from 'payload'

import { isOrgAdmin, isUser, relId } from '@/access/taskban/roles'
import {
  canWriteInProject,
  projectAdminOnly,
  projectIdsWithRole,
  projectRole,
  projectScopedRead,
} from '@/access/taskban/projectAccess'
import { immutable, setCreatedBy } from '@/hooks/taskban/setCreatedBy'

const HEX = /^#[0-9a-f]{6}$/i

/** Case-insensitive key a label name is unique by, within its project. */
export const labelNameKey = (name: string) => name.trim().toLocaleLowerCase()

/** Trims the name, normalises the color and rejects a name already used in the project. */
const normaliseLabel: CollectionBeforeValidateHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data) return data
  if (typeof data.name === 'string') data.name = data.name.trim()
  if (typeof data.color === 'string') data.color = data.color.trim().toLowerCase()

  const name = (data.name ?? originalDoc?.name) as string | undefined
  if (!name) return data
  data.nameKey = labelNameKey(name)

  // The project never changes after create (see `immutable`).
  const projectId = relId(operation === 'create' ? data.project : originalDoc?.project)
  if (projectId === null) return data
  const and: Where[] = [{ project: { equals: projectId } }, { nameKey: { equals: data.nameKey } }]
  if (operation === 'update' && originalDoc?.id) and.push({ id: { not_equals: originalDoc.id } })
  const { totalDocs } = await req.payload.count({
    collection: 'labels',
    where: { and },
    overrideAccess: true,
    req,
  })
  if (totalDocs > 0) throw new APIError('A label with this name already exists.', 400)
  return data
}

export const Labels: CollectionConfig = {
  slug: 'labels',
  admin: { group: 'TaskBan', useAsTitle: 'name', defaultColumns: ['name', 'color', 'project'] },
  access: {
    read: projectScopedRead(),
    // Any project member except viewers.
    create: async ({ req, data }) => {
      if (isOrgAdmin(req.user)) return true
      if (!isUser(req.user)) return false
      if (!data) return (await projectIdsWithRole(req, ['admin', 'member'])).length > 0
      return canWriteInProject(await projectRole(req, data.project))
    },
    // Renaming, recoloring and deleting: project admins only (org admins: all).
    update: projectAdminOnly(),
    delete: projectAdminOnly(),
  },
  hooks: {
    beforeValidate: [normaliseLabel],
    beforeChange: [immutable('project'), setCreatedBy('createdBy')],
  },
  indexes: [{ fields: ['project', 'nameKey'], unique: true }],
  fields: [
    { name: 'project', type: 'relationship', relationTo: 'projects', required: true, index: true },
    { name: 'name', type: 'text', required: true, maxLength: 40 },
    {
      name: 'nameKey',
      type: 'text',
      // Server-owned: always rebuilt from `name` in `normaliseLabel`.
      admin: { hidden: true },
    },
    {
      name: 'color',
      type: 'text',
      required: true,
      defaultValue: '#64748b',
      validate: (value: unknown) =>
        typeof value === 'string' && HEX.test(value)
          ? true
          : 'Color must be a hex value like #3b82f6.',
    },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { readOnly: true, position: 'sidebar' },
    },
  ],
}
