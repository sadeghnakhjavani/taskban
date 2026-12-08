import type { CollectionConfig } from 'payload'

import { isPanelUser, userId } from '@/access/taskban/roles'

const ownOnly = ({ req }: { req: { user: Parameters<typeof userId>[0] } }) => {
  if (isPanelUser(req.user)) return true
  const uid = userId(req.user)
  return uid ? { recipient: { equals: uid } } : false
}

export const Notifications: CollectionConfig = {
  slug: 'notifications',
  admin: { group: 'TaskBan', defaultColumns: ['recipient', 'type', 'readAt', 'createdAt'] },
  defaultSort: '-createdAt',
  access: {
    read: ownOnly,
    create: () => false, // created by server hooks only
    update: ownOnly,
    delete: ownOnly,
  },
  hooks: {
    // Recipients may only mark as read.
    beforeChange: [
      ({ data, operation, originalDoc }) =>
        operation === 'update' && originalDoc ? { ...originalDoc, readAt: data.readAt ?? null } : data,
    ],
  },
  fields: [
    { name: 'recipient', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'type', type: 'text', required: true, index: true },
    { name: 'data', type: 'json' },
    { name: 'readAt', type: 'date', index: true },
  ],
}
