import { APIError, type CollectionBeforeChangeHook, type CollectionConfig, type Where } from 'payload'

import { ownerOnly, userCreate } from '@/access/taskban/shares'
import { userId } from '@/access/taskban/roles'

/** Case-insensitive key a note label is unique by, per owner. */
export const noteLabelKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/** The owner is the creator (immutable); a name is unique among the owner's labels. */
const ownAndUnique: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (operation === 'create') data.owner = userId(req.user) ?? data.owner
  else if (originalDoc) data.owner = originalDoc.owner
  if (typeof data.name === 'string') data.name = data.name.trim().replace(/\s+/g, ' ')
  const name = (data.name ?? originalDoc?.name) as string | undefined
  if (!name) return data
  data.nameKey = noteLabelKey(name)
  const and: Where[] = [{ owner: { equals: data.owner } }, { nameKey: { equals: data.nameKey } }]
  if (originalDoc?.id) and.push({ id: { not_equals: originalDoc.id } })
  const { totalDocs } = await req.payload.count({ collection: 'note-labels', where: { and }, overrideAccess: true, req })
  if (totalDocs > 0) throw new APIError('A label with this name already exists.', 400)
  return data
}

/** A person's own labels for their notes (Keep-style), outside any workspace. */
export const NoteLabels: CollectionConfig = {
  slug: 'note-labels',
  admin: { group: 'TaskBan', useAsTitle: 'name', defaultColumns: ['name', 'owner'] },
  access: { read: ownerOnly, create: userCreate, update: ownerOnly, delete: ownerOnly },
  hooks: { beforeChange: [ownAndUnique] },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', index: true, admin: { readOnly: true } },
    { name: 'name', type: 'text', required: true, maxLength: 50 },
    { name: 'nameKey', type: 'text', index: true, admin: { hidden: true } },
  ],
}
