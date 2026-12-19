import type { CollectionConfig } from 'payload'

import {
  FixedToolbarFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import path from 'path'
import { fileURLToPath } from 'url'

import { adminOnly } from '@/access/adminOnly'
import { mediaRead, stampMedia } from '@/access/taskban/mediaAccess'
import { canUseApp } from '@/access/taskban/projectAccess'
import { isPanelUser } from '@/access/taskban/roles'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export const Media: CollectionConfig = {
  admin: {
    group: 'Content',
  },
  slug: 'media',
  access: {
    // TaskBan users upload attachments/avatars (and workspace logos).
    create: async (args) => Boolean(adminOnly(args)) || canUseApp(args.req),
    delete: adminOnly,
    // Private by default: see `MediaScope` in mediaAccess.ts.
    read: mediaRead,
    update: adminOnly,
  },
  hooks: {
    beforeChange: [stampMedia],
  },
  fields: [
    /** Who uploaded it (a TaskBan user); set on upload, never by the caller. */
    {
      name: 'uploadedBy',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'scope',
      type: 'select',
      defaultValue: 'private',
      index: true,
      options: ['private', 'profile', 'public'],
      access: { create: ({ req }) => isPanelUser(req.user), update: ({ req }) => isPanelUser(req.user) },
    },
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
    {
      name: 'caption',
      type: 'richText',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => {
          return [...rootFeatures, FixedToolbarFeature(), InlineToolbarFeature()]
        },
      }),
    },
  ],
  upload: {
    staticDir: path.resolve(dirname, '../../public/media'),
  },
}
