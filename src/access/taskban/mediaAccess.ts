import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionBeforeChangeHook, type PayloadRequest, type Where } from 'payload'

import type { Media } from '@/payload-types'

import { isPanelUser, isUser, relId, sameId, userId } from './roles'

/**
 * Who may see a file in the media library.
 * - `private` (every upload by a TaskBan user): its uploader, and whoever can read a task, comment,
 *   note or mind map that uses it; a mind map's public link opens its images too.
 * - `profile` (used as a user or project avatar or a workspace logo): any signed-in user.
 * - `public`: anyone. Only the admin panel sets it.
 */
export type MediaScope = 'private' | 'profile' | 'public'

type MediaDoc = Pick<Media, 'filename' | 'id'> & { scope?: MediaScope | null; uploadedBy?: unknown }

const scopeOf = (media: MediaDoc): MediaScope => media.scope ?? 'private'

const findMedia = async (req: PayloadRequest, where: Where): Promise<MediaDoc | null> => {
  const { docs } = await req.payload.find({
    collection: 'media',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    select: { filename: true, scope: true, uploadedBy: true },
    where,
  })
  return (docs[0] as MediaDoc | undefined) ?? null
}

const db = async (req: PayloadRequest) => {
  const adapter = req.payload.db as unknown as PostgresAdapter
  return (req.transactionID && adapter.sessions?.[await req.transactionID]?.db) || adapter.drizzle
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`)

/**
 * Mind maps whose JSON points at this file (`…/api/media/file/<name>` followed by a quote or `?`):
 * mind map images are kept as URLs, not as relations.
 */
export const mindmapsUsing = async (
  req: PayloadRequest,
  filename: null | string | undefined,
): Promise<Array<{ id: number; public: boolean }>> => {
  if (!filename) return []
  const names = [...new Set([filename, encodeURIComponent(filename), encodeURI(filename)])]
  const patterns = names.flatMap((n) => {
    const base = `%/api/media/file/${escapeLike(n)}`
    return [`${base}"%`, `${base}?%`]
  })
  const conn = await db(req)
  const { rows } = (await conn.execute(sql`
    SELECT "id", ("share_token" IS NOT NULL AND "trashed_at" IS NULL) AS "public"
      FROM "mindmaps"
     WHERE "data"::text LIKE ANY (ARRAY[${sql.join(
       patterns.map((p) => sql`${p}`),
       sql`, `,
     )}]::text[])
  `)) as { rows: Array<{ id: number; public: boolean }> }
  return rows
}

/** Whether the current request may see this one file (see `MediaScope`). */
export const canReadMedia = async (req: PayloadRequest, media: MediaDoc): Promise<boolean> => {
  if (isPanelUser(req.user)) return true
  const scope = scopeOf(media)
  if (scope === 'public') return true
  const uid = userId(req.user)
  if (uid !== null) {
    if (scope === 'profile' || sameId(media.uploadedBy, uid)) return true
    const id = media.id
    const asUser = { overrideAccess: false, req } as const
    const used = await Promise.all([
      req.payload.count({
        collection: 'tasks',
        ...asUser,
        where: { or: [{ attachments: { in: [id] } }, { cover: { equals: id } }] },
      }),
      req.payload.count({ collection: 'comments', ...asUser, where: { attachments: { in: [id] } } }),
      req.payload.count({ collection: 'notes', ...asUser, where: { 'images.image': { equals: id } } }),
    ])
    if (used.some((r) => r.totalDocs > 0)) return true
  }
  const maps = await mindmapsUsing(req, media.filename)
  if (maps.some((m) => m.public)) return true
  if (uid === null || !maps.length) return false
  const { totalDocs } = await req.payload.count({
    collection: 'mindmaps',
    overrideAccess: false,
    req,
    where: { id: { in: maps.map((m) => m.id) } },
  })
  return totalDocs > 0
}

/** Ids of the files used by the tasks, comments and notes the current user can read. */
const readableMediaIds = async (req: PayloadRequest): Promise<Array<number | string>> => {
  const key = `__tb_readableMedia_${userId(req.user)}`
  const cached = req.context?.[key] as Array<number | string> | undefined
  if (cached) return cached
  const asUser = { depth: 0, overrideAccess: false, pagination: false, req } as const
  const [tasks, comments, notes] = await Promise.all([
    req.payload.find({ collection: 'tasks', ...asUser, select: { attachments: true, cover: true } }),
    req.payload.find({ collection: 'comments', ...asUser, select: { attachments: true } }),
    req.payload.find({ collection: 'notes', ...asUser, select: { images: true } }),
  ])
  const ids = new Set<number | string>()
  const add = (value: unknown) => {
    const id = relId(value)
    if (id !== null) ids.add(id)
  }
  for (const t of tasks.docs) {
    for (const a of t.attachments ?? []) add(a)
    add(t.cover)
  }
  for (const c of comments.docs) for (const a of c.attachments ?? []) add(a)
  for (const n of notes.docs) for (const row of n.images ?? []) add(row.image)
  const list = [...ids]
  if (req.context) req.context[key] = list
  return list
}

/**
 * Read access for `media`. One file (by id, or by name when its bytes are served) is checked with
 * `canReadMedia`; a list shows the user's own uploads, profile pictures and the files of what they
 * can read. Anonymous callers list nothing.
 */
export const mediaRead: Access = async ({ data, id, isReadingStaticFile, req }) => {
  if (isPanelUser(req.user)) return true
  if (isReadingStaticFile || id !== undefined) {
    const filename = (data as { filename?: unknown } | undefined)?.filename
    const media = isReadingStaticFile
      ? typeof filename === 'string'
        ? await findMedia(req, { filename: { equals: filename } })
        : null
      : await findMedia(req, { id: { equals: id } })
    return media ? canReadMedia(req, media) : false
  }
  const uid = userId(req.user)
  if (uid === null) return false
  const ids = await readableMediaIds(req)
  const or: Where[] = [{ uploadedBy: { equals: uid } }, { scope: { in: ['profile', 'public'] } }]
  if (ids.length) or.push({ id: { in: ids } })
  return { or }
}

/** On upload: the uploader is the signed-in user and the file starts private. Never set by the caller. */
export const stampMedia: CollectionBeforeChangeHook = ({ context, data, operation, originalDoc, req }) => {
  const requested = context?.mediaScope as MediaScope | undefined
  if (operation === 'create') {
    data.uploadedBy = userId(req.user) ?? null
    if (!isPanelUser(req.user)) data.scope = requested ?? 'private'
  } else if (originalDoc) {
    data.uploadedBy = originalDoc.uploadedBy ?? null
    if (!isPanelUser(req.user)) data.scope = requested ?? originalDoc.scope ?? 'private'
  }
  return data
}

type MediaField = {
  /** The media ids the field holds in a doc (or in incoming data). */
  ids: (doc: Record<string, unknown>) => Array<number | string>
  name: string
  /** Avatars and logos: any signed-in user sees them, so only your own uploads may go there. */
  profile?: boolean
}

const many = (value: unknown): Array<number | string> =>
  (Array.isArray(value) ? value : []).map(relId).filter((x): x is number | string => x !== null)
const one = (value: unknown): Array<number | string> => {
  const id = relId(value)
  return id === null ? [] : [id]
}

export const mediaFields = {
  attachments: { ids: (d) => many(d.attachments), name: 'attachments' },
  avatar: { ids: (d) => one(d.avatar), name: 'avatar', profile: true },
  cover: { ids: (d) => one(d.cover), name: 'cover' },
  logo: { ids: (d) => one(d.logo), name: 'logo', profile: true },
  noteImages: {
    ids: (d) =>
      (Array.isArray(d.images) ? d.images : []).flatMap((row) => one((row as { image?: unknown })?.image)),
    name: 'images',
  },
} satisfies Record<string, MediaField>

/**
 * A TaskBan user may only put a file on a doc if they could already see it: their own upload, or
 * one used by something they can read (copying a card or a note). Avatars and logos take only the
 * user's own uploads (or files that are profile pictures already), and become `profile`.
 */
export const guardMediaRefs =
  (fields: MediaField[]): CollectionBeforeChangeHook =>
  async ({ data, originalDoc, req }) => {
    if (!isUser(req.user)) return data
    const uid = userId(req.user)
    for (const field of fields) {
      if (data[field.name] === undefined) continue
      const before = new Set(field.ids((originalDoc ?? {}) as Record<string, unknown>).map(String))
      const added = [...new Set(field.ids(data).map(String))].filter((id) => !before.has(id))
      for (const id of added) {
        const media = await findMedia(req, { id: { equals: id } })
        if (!media) throw new APIError('That file does not exist.', 400)
        const scope = scopeOf(media)
        const allowed = field.profile
          ? scope !== 'private' || sameId(media.uploadedBy, uid)
          : await canReadMedia(req, media)
        if (!allowed) throw new APIError('You can only use files you uploaded or can already see.', 403)
        if (field.profile && scope === 'private')
          await req.payload.update({
            collection: 'media',
            context: { mediaScope: 'profile' },
            data: {},
            depth: 0,
            id: media.id,
            overrideAccess: true,
            req,
          })
      }
    }
    return data
  }
