import type { CollectionConfig } from 'payload'

import { workspaceCreate } from '@/access/taskban/projectAccess'
import { isPanelUser, userId } from '@/access/taskban/roles'

const ownOnly = ({ req }: { req: { user: Parameters<typeof userId>[0] } }) => {
  if (isPanelUser(req.user)) return true
  const uid = userId(req.user)
  return uid ? { user: { equals: uid } } : false
}

export const DeviceTokens: CollectionConfig = {
  slug: 'device-tokens',
  admin: { group: 'TaskBan', defaultColumns: ['user', 'provider', 'platform', 'updatedAt'] },
  access: {
    read: ownOnly,
    create: workspaceCreate,
    update: ownOnly,
    delete: ownOnly,
  },
  hooks: {
    beforeChange: [
      ({ data, operation, originalDoc, req }) => {
        const uid = userId(req.user)
        if (operation === 'create' && uid) data.user = uid
        if (operation === 'update' && originalDoc) data.user = originalDoc.user
        return data
      },
    ],
  },
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    {
      name: 'provider',
      type: 'select',
      required: true,
      defaultValue: 'fcm',
      options: [{ label: 'FCM', value: 'fcm' }],
    },
    { name: 'token', type: 'text', required: true, unique: true },
    {
      name: 'platform',
      type: 'select',
      options: [
        { label: 'Android', value: 'android' },
        { label: 'iOS', value: 'ios' },
        { label: 'Web', value: 'web' },
      ],
    },
  ],
}
