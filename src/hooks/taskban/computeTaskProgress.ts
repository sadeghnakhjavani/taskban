import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  PayloadRequest,
} from 'payload'

import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'

import { relId } from '@/access/taskban/roles'

type Checklist = { items?: Array<{ done?: boolean | null }> | null }

/** Task progress: no items → 1 unit (done when status is `done`); otherwise count items. */
export const computeTaskProgress: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const checklists = (data.checklists ?? originalDoc?.checklists ?? []) as Checklist[]
  const items = checklists.flatMap((c) => c.items ?? [])
  const completed = (data.status ?? originalDoc?.status) === 'done'
  if (items.length === 0) {
    data.progressTotal = 1
    data.progressDone = completed ? 1 : 0
  } else {
    data.progressTotal = items.length
    data.progressDone = items.filter((i) => i.done).length
  }
  return data
}

/**
 * Recompute project totals = Σ done / Σ total over non-archived tasks, in ONE SQL statement
 * inside the current transaction. A `payload.update` on the project would rewrite its
 * `members` array, which races when several tasks change at once (bulk delete/update).
 */
export const recomputeProjectProgress = async (req: PayloadRequest, projectId: unknown) => {
  const pid = relId(projectId)
  if (pid === null) return
  const adapter = req.payload.db as unknown as PostgresAdapter
  const db = (req.transactionID && adapter.sessions?.[await req.transactionID]?.db) || adapter.drizzle
  await db.execute(sql`
    UPDATE "projects" AS p
       SET "progress_done" = s.done, "progress_total" = s.total
      FROM (
        SELECT COALESCE(SUM("progress_done"), 0)::int AS done,
               COALESCE(SUM("progress_total"), 0)::int AS total
          FROM "tasks"
         WHERE "project_id" = ${Number(pid)} AND "archived" IS NOT TRUE AND "trashed_at" IS NULL
      ) AS s
     WHERE p."id" = ${Number(pid)}
  `)
}

export const projectProgressAfterChange: CollectionAfterChangeHook = async ({ doc, req }) => {
  await recomputeProjectProgress(req, doc.project)
  return doc
}

export const projectProgressAfterDelete: CollectionAfterDeleteHook = async ({ doc, req, context }) => {
  if (context?.skipProgress) return doc
  await recomputeProjectProgress(req, doc.project)
  return doc
}
