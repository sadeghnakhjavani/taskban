import type { CollectionConfig } from 'payload'

import { ownerOnly, sharedRead, sharedUpdate, userCreate } from '@/access/taskban/shares'
import { ownedShares } from '@/hooks/taskban/ownedShares'
import { sharesField } from './Notes'
import { MAX_FILE_BYTES } from '../../lib/whiteboard'

/**
 * A personal Excalidraw whiteboard (outside any workspace, like notes and mind maps): the owner
 * shares it with view or edit rights and may open a view-only public link (`/w/<token>`).
 *
 * Live editing goes through the realtime server (`realtime/`); `scene` is the saved state, merged
 * element by element in `saveScene` (src/app/(app)/whiteboardActions.ts), so concurrent saves
 * never overwrite each other. Images live in `whiteboard-files`.
 */
export const Whiteboards: CollectionConfig = {
  slug: 'whiteboards',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'owner', 'updatedAt'] },
  access: {
    read: sharedRead('whiteboards'),
    create: userCreate,
    update: sharedUpdate('whiteboards'),
    delete: ownerOnly,
  },
  hooks: {
    beforeChange: [ownedShares],
    afterDelete: [
      async ({ id, req }) => {
        await req.payload.delete({ collection: 'whiteboard-files', where: { board: { equals: id } }, overrideAccess: true, req })
      },
    ],
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', index: true, admin: { readOnly: true } },
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'title', type: 'text', required: true },
    /** Canvas background: a key of `NOTE_PALETTE`; `default` is the site's own background. */
    { name: 'color', type: 'text', defaultValue: 'default' },
    /** `{ elements: ExcalidrawElement[] }`, deleted elements kept as tombstones for merging. */
    { name: 'scene', type: 'json' },
    /** A small SVG preview for the list, refreshed by editors on save. */
    // Payload caps text at 40,000 characters unless a field says otherwise.
    { name: 'preview', type: 'textarea', admin: { hidden: true }, maxLength: 400_000 },
    /** In the trash since (purged after `PERSONAL_TRASH_DAYS`); only the owner sets it. */
    { name: 'trashedAt', type: 'date', index: true },
    sharesField,
    /**
     * The public, view-only link (`/w/<token>`); empty while off. Set only by `setWhiteboardLink`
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
  ],
}

/**
 * Images placed on a whiteboard (Excalidraw `BinaryFileData`), one row per `fileId`. Written and
 * read only by the server actions, which check the board's access first.
 */
export const WhiteboardFiles: CollectionConfig = {
  slug: 'whiteboard-files',
  admin: { group: 'TaskBan', hidden: true },
  access: {
    read: () => false,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'board', type: 'relationship', relationTo: 'whiteboards', required: true, index: true },
    { name: 'fileId', type: 'text', required: true, index: true },
    { name: 'mimeType', type: 'text', required: true },
    { name: 'dataURL', type: 'textarea', required: true, maxLength: Math.ceil(MAX_FILE_BYTES * 1.4) },
  ],
}
