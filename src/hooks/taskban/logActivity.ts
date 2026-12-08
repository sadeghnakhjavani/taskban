import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, PayloadRequest } from 'payload'

import { userId, relId } from '@/access/taskban/roles'

const IGNORED = new Set(['updatedAt', 'createdAt', 'progressDone', 'progressTotal'])

/**
 * A field value with populated documents (users, lists, labels, media…) cut down to their ids, so
 * a REST call with `depth` does not log `list: 8 → {…list 8…}` as a change, nor copy whole
 * documents (with members' mobiles) into the log. Array rows without timestamps (checklist items,
 * project members) are kept, with the relations inside them slimmed too.
 */
const slim = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(slim)
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if ('id' in record && ('createdAt' in record || 'updatedAt' in record)) return record.id
    return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, slim(v)]))
  }
  return value
}

const diffDocs = (prev: Record<string, unknown> = {}, next: Record<string, unknown> = {}) => {
  const changes: Record<string, { from: unknown; to: unknown }> = {}
  for (const key of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (IGNORED.has(key)) continue
    // Field by field: the documents themselves have ids and timestamps.
    const from = slim(prev[key] ?? null)
    const to = slim(next[key] ?? null)
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[key] = { from, to }
  }
  return changes
}

const write = async (
  req: PayloadRequest,
  entityType: string,
  doc: Record<string, unknown>,
  action: 'create' | 'update' | 'delete',
  diff: Record<string, unknown> | null,
) => {
  const project = entityType === 'project' ? relId(doc.id) : relId(doc.project)
  if (project === null) return
  await req.payload.create({
    collection: 'activities',
    data: {
      project: project as number,
      actor: (userId(req.user) as number | null) ?? null,
      entityType: entityType as 'task',
      entityId: String(doc.id),
      action,
      diff,
    },
    overrideAccess: true,
    depth: 0,
    req,
  })
}

/** Activity log — the base of monitoring reports. */
export const logActivityAfterChange =
  (entityType: string): CollectionAfterChangeHook =>
  async ({ doc, previousDoc, operation, req, context }) => {
    if (context?.skipActivity) return doc
    if (operation === 'create') {
      await write(req, entityType, doc, 'create', null)
    } else {
      const diff = diffDocs(previousDoc, doc)
      if (Object.keys(diff).length) await write(req, entityType, doc, 'update', diff)
    }
    return doc
  }

export const logActivityAfterDelete =
  (entityType: string): CollectionAfterDeleteHook =>
  async ({ doc, req, context }) => {
    if (context?.skipActivity) return doc
    await write(req, entityType, doc, 'delete', null)
    return doc
  }
