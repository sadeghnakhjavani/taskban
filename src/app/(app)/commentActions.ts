'use server'

import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import type { Comment, Media } from '@/payload-types'

/** A file on a comment, as the card form shows files. */
export type CommentFile = { file: string; id: number; mimeType: null | string; name: string; url: null | string }

/** A comment as the card's comment box shows it (people are resolved from the card's members). */
export type CommentRow = {
  authorId: null | number
  body: string
  createdAt: string
  files: CommentFile[]
  id: number
  mentions: number[]
  parentId: null | number
}

const baseName = (filename: string) => filename.replace(/\.[^./\\]{1,8}$/, '') || filename

const ids = (list: unknown) =>
  ((Array.isArray(list) ? list : []) as unknown[])
    .map(relId)
    .filter((x): x is number => typeof x === 'number')

const toRow = (c: Comment, media: Map<number, Media>): CommentRow => {
  const names = (c.attachmentNames ?? {}) as Record<string, string>
  return {
    authorId: (relId(c.author) as null | number) ?? null,
    body: c.body ?? '',
    createdAt: c.createdAt,
    files: ids(c.attachments)
      .map((id) => media.get(id))
      .filter((m): m is Media => !!m)
      .map((m) => ({
        file: m.filename ?? '',
        id: m.id,
        mimeType: m.mimeType ?? null,
        name: names[String(m.id)] || baseName(m.filename ?? ''),
        url: m.url ?? null,
      })),
    id: c.id,
    mentions: ids(c.mentions),
    parentId: (relId(c.parent) as null | number) ?? null,
  }
}

const mediaOf = async (payload: Awaited<ReturnType<typeof getPayload>>, comments: Comment[]) => {
  const wanted = [...new Set(comments.flatMap((c) => ids(c.attachments)))]
  if (!wanted.length) return new Map<number, Media>()
  const { docs } = await payload.find({
    collection: 'media',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { id: { in: wanted } },
  })
  return new Map(docs.map((m) => [m.id, m]))
}

/** A card's comments, oldest first, read as the signed-in user. */
export async function listComments(taskId: number): Promise<CommentRow[] | null> {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(taskId)) return null
  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'comments',
    depth: 0,
    limit: 500,
    overrideAccess: false,
    sort: 'createdAt',
    user,
    where: { task: { equals: taskId } },
  })
  const media = await mediaOf(payload, docs)
  return docs.map((c) => toRow(c, media))
}

export type NewComment = {
  attachmentNames: Record<string, string>
  attachments: number[]
  body: string
  mentions: number[]
  parentId: null | number
  taskId: number
}

/** Adds a comment (or a reply). The collection's hooks check the task, mentions and notify. */
export async function addComment(input: NewComment): Promise<{ comment?: CommentRow; error?: string }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(input.taskId)) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    const doc = await payload.create({
      collection: 'comments',
      data: {
        attachmentNames: input.attachmentNames,
        attachments: input.attachments.filter(Number.isInteger),
        body: input.body,
        mentions: input.mentions.filter(Number.isInteger),
        parent: input.parentId ?? undefined,
        task: input.taskId,
      },
      depth: 0,
      overrideAccess: false,
      user,
    })
    return { comment: toRow(doc, await mediaOf(payload, [doc])) }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return { error: /not allowed|forbidden/i.test(message) ? t('comments.notAllowed') : t('comments.failed') }
  }
}

/** Deletes a comment: its author or a project admin (the collection decides). */
export async function deleteComment(commentId: number): Promise<{ error?: string }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(commentId)) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    await payload.delete({ collection: 'comments', id: commentId, overrideAccess: false, user })
    return {}
  } catch {
    return { error: t('comments.deleteFailed') }
  }
}

/** Changes a comment's text: only its author (the collection's access rule decides). */
export async function updateComment(
  commentId: number,
  input: {
    attachmentNames?: Record<string, string>
    attachments?: number[]
    body: string
    mentions: number[]
  },
): Promise<{ comment?: CommentRow; error?: string }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(commentId)) return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    const doc = await payload.update({
      collection: 'comments',
      id: commentId,
      data: {
        body: input.body,
        mentions: input.mentions.filter(Number.isInteger),
        ...(input.attachments
          ? {
              attachmentNames: input.attachmentNames ?? {},
              attachments: input.attachments.filter(Number.isInteger),
            }
          : {}),
      },
      depth: 0,
      overrideAccess: false,
      user,
    })
    return { comment: toRow(doc, await mediaOf(payload, [doc])) }
  } catch {
    return { error: t('comments.failed') }
  }
}
