import { APIError, type CollectionConfig, type Field } from 'payload'

import { canCreateNote } from '@/access/taskban/freePlan'
import { ownerOnly, sharedRead, sharedUpdate } from '@/access/taskban/shares'
import { ownedShares } from '@/hooks/taskban/ownedShares'

export const sharesField: Field = {
  name: 'shares',
  type: 'array',
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    {
      name: 'permission',
      type: 'select',
      required: true,
      defaultValue: 'view',
      options: [
        { label: 'View', value: 'view' },
        { label: 'Edit', value: 'edit' },
      ],
    },
  ],
}

/** Private notes; visible to owner + shares. Monitoring shows counts only. */
export const Notes: CollectionConfig = {
  slug: 'notes',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'owner', 'pinned', 'updatedAt'] },
  access: {
    read: sharedRead('notes'),
    // Free plan: up to `FREE_PLAN.notes` notes (checked again before saving).
    create: ({ req }) => canCreateNote(req),
    update: sharedUpdate('notes'),
    delete: ownerOnly,
  },
  hooks: {
    beforeChange: [
      async (args) => {
        if (args.operation === 'create' && args.req.user && !(await canCreateNote(args.req)))
          throw new APIError('Note limit reached on the free plan.', 403)
        return ownedShares(args)
      },
    ],
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', index: true, admin: { readOnly: true } },
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'title', type: 'text' },
    { name: 'content', type: 'textarea' },
    { name: 'color', type: 'text' },
    { name: 'pinned', type: 'checkbox', defaultValue: false },
    {
      name: 'checklist',
      type: 'array',
      fields: [
        { name: 'text', type: 'text', required: true },
        { name: 'done', type: 'checkbox', defaultValue: false },
      ],
    },
    { name: 'archived', type: 'checkbox', defaultValue: false, index: true },
    sharesField,
  ],
}
