import type { CollectionConfig } from 'payload'

import {
  projectAdminCreate,
  projectAdminOnly,
  projectScopedRead,
} from '@/access/taskban/projectAccess'
import { immutable } from '@/hooks/taskban/setCreatedBy'

export const Labels: CollectionConfig = {
  slug: 'labels',
  admin: { group: 'TaskBan', useAsTitle: 'name', defaultColumns: ['name', 'color', 'project'] },
  access: {
    read: projectScopedRead(),
    create: projectAdminCreate(),
    update: projectAdminOnly(),
    delete: projectAdminOnly(),
  },
  hooks: { beforeChange: [immutable('project')] },
  fields: [
    { name: 'project', type: 'relationship', relationTo: 'projects', required: true, index: true },
    { name: 'name', type: 'text', required: true },
    { name: 'color', type: 'text', required: true, defaultValue: '#64748b' },
  ],
}
