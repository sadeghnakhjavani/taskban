import { APIError, type CollectionBeforeChangeHook, type CollectionConfig, type Field } from 'payload'

import { guardMediaRefs, mediaFields } from '@/access/taskban/mediaAccess'

import { canCreateNote } from '@/access/taskban/freePlan'
import { isPanelUser, relId, sameId, userId } from '@/access/taskban/roles'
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

/** Keep's note backgrounds; the colors themselves live in the app's CSS (light and dark). */
export const NOTE_COLORS = [
  'default',
  'coral',
  'peach',
  'sand',
  'mint',
  'sage',
  'fog',
  'storm',
  'dusk',
  'blossom',
  'clay',
  'chalk',
] as const
export type NoteColor = (typeof NOTE_COLORS)[number]

/** Days a trashed note waits before it is deleted for good (as in Keep). */
export const NOTE_TRASH_DAYS = 7

/**
 * Only the owner trashes a note or files it under labels (their own labels); collaborators edit
 * the rest. Labels must belong to the owner.
 */
const ownerFields: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation === 'update' && originalDoc && !isPanelUser(req.user) && !sameId(originalDoc.owner, userId(req.user))) {
    data.trashedAt = originalDoc.trashedAt
    data.labels = originalDoc.labels
  }
  if (Array.isArray(data.labels) && data.labels.length) {
    const owner = relId(data.owner ?? originalDoc?.owner)
    const ids = (data.labels as unknown[]).map(relId).filter((id) => id !== null)
    const { totalDocs } = await req.payload.count({
      collection: 'note-labels',
      where: { and: [{ id: { in: ids } }, { owner: { equals: owner } }] },
      overrideAccess: true,
      req,
    })
    if (totalDocs !== new Set(ids.map(String)).size) throw new APIError('Unknown label.', 400)
  }
  if (typeof data.color === 'string' && !(NOTE_COLORS as readonly string[]).includes(data.color)) data.color = 'default'
  return data
}

/** Private notes (Google Keep-like); visible to owner + shares. The radar shows counts only. */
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
      guardMediaRefs([mediaFields.noteImages]),
      async (args) => {
        if (args.operation === 'create' && args.req.user && !(await canCreateNote(args.req)))
          throw new APIError('Note limit reached on the free plan.', 403)
        return ownedShares(args)
      },
      ownerFields,
    ],
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', index: true, admin: { readOnly: true } },
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'title', type: 'text', maxLength: 1000 },
    { name: 'content', type: 'textarea', maxLength: 20000 },
    { name: 'color', type: 'text', defaultValue: 'default' },
    { name: 'pinned', type: 'checkbox', defaultValue: false },
    // Shown as a checklist (`checklist`) instead of free text (`content`).
    { name: 'isList', type: 'checkbox', defaultValue: false },
    {
      name: 'checklist',
      type: 'array',
      fields: [
        { name: 'text', type: 'text' },
        { name: 'done', type: 'checkbox', defaultValue: false },
      ],
    },
    {
      name: 'images',
      type: 'array',
      maxRows: 12,
      fields: [{ name: 'image', type: 'upload', relationTo: 'media', required: true }],
    },
    // Handwriting drawn with a pen/stylus (src/lib/drawing.ts): strokes, so it stays editable.
    { name: 'drawing', type: 'json' },
    {
      // Previews of links found in the text, fetched by the server (`src/lib/linkPreview.ts`).
      name: 'links',
      type: 'array',
      admin: { readOnly: true },
      fields: [
        { name: 'url', type: 'text', required: true },
        { name: 'title', type: 'text' },
        { name: 'description', type: 'text' },
        { name: 'image', type: 'text' },
        { name: 'siteName', type: 'text' },
        // Removed from the note by its user ("Remove preview"); stays so it is not fetched again.
        { name: 'hidden', type: 'checkbox', defaultValue: false },
      ],
    },
    { name: 'labels', type: 'relationship', relationTo: 'note-labels', hasMany: true, index: true },
    { name: 'reminderAt', type: 'date', index: true },
    /** The reminder repeats (src/lib/recurrence.ts), relative to `reminderAt`. */
    { name: 'recurrence', type: 'json' },
    // Position in the grid: higher comes first (new notes go on top).
    { name: 'order', type: 'number', index: true },
    { name: 'archived', type: 'checkbox', defaultValue: false, index: true },
    { name: 'trashedAt', type: 'date', index: true },
    sharesField,
  ],
}
