import type { CollectionConfig } from 'payload'

import { userCreate, ownerOnly, sharedRead, sharedUpdate } from '@/access/taskban/shares'
import { optimisticVersion, ownedShares } from '@/hooks/taskban/ownedShares'
import { sanitizeMindmap } from '@/lib/mindmapSanitize'
import { sharesField } from './Notes'

/** Not realtime; concurrent edits are guarded by `version` (optimistic locking). */
export const Mindmaps: CollectionConfig = {
  slug: 'mindmaps',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'owner', 'version', 'updatedAt'] },
  access: {
    read: sharedRead('mindmaps'),
    create: userCreate,
    update: sharedUpdate('mindmaps'),
    delete: ownerOnly,
  },
  hooks: {
    beforeChange: [
      ownedShares,
      optimisticVersion,
      // Node text reaches `innerHTML` in the editor, so nothing unsafe is ever stored.
      ({ data }) => {
        if (data.data) data.data = sanitizeMindmap(data.data)
        return data
      },
    ],
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', index: true, admin: { readOnly: true } },
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'title', type: 'text', required: true },
    { name: 'data', type: 'json' },
    /** A small SVG preview for the list, refreshed by editors on save. */
    { name: 'preview', type: 'textarea', admin: { hidden: true }, maxLength: 400_000 },
    /** In the trash since (purged after `PERSONAL_TRASH_DAYS`); only the owner sets it. */
    { name: 'trashedAt', type: 'date', index: true },
    sharesField,
    /**
     * The public, view-only link (`/mm/<token>`); empty while off. Set only by `setMindmapLink`
     * (the owner), never through the API.
     */
    {
      name: 'shareToken',
      type: 'text',
      unique: true,
      index: true,
      access: { create: () => false, update: () => false },
      admin: { readOnly: true },
    },
    { name: 'version', type: 'number', defaultValue: 1, admin: { readOnly: true } },
  ],
}
