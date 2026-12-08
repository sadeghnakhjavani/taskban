import type { CollectionConfig } from 'payload'

import { projectScopedRead } from '@/access/taskban/projectAccess'

/** Written only by hooks (overrideAccess); read-only for everyone. */
export const Activities: CollectionConfig = {
  slug: 'activities',
  admin: { group: 'TaskBan', defaultColumns: ['action', 'entityType', 'actor', 'project', 'createdAt'] },
  defaultSort: '-createdAt',
  access: {
    read: projectScopedRead(),
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'project', type: 'relationship', relationTo: 'projects', required: true, index: true },
    { name: 'actor', type: 'relationship', relationTo: 'users', index: true },
    {
      name: 'entityType',
      type: 'select',
      required: true,
      options: ['task', 'list', 'comment', 'project'].map((v) => ({ label: v, value: v })),
    },
    { name: 'entityId', type: 'text', required: true, index: true },
    {
      name: 'action',
      type: 'select',
      required: true,
      options: ['create', 'update', 'delete'].map((v) => ({ label: v, value: v })),
    },
    { name: 'diff', type: 'json' },
  ],
}
