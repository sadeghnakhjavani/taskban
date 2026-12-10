import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

import { relId } from '@/access/taskban/roles'
import { cleanExceptions } from '@/lib/recurrence'
import { advanceSeries } from '@/lib/series'

/** A task occurrence just approved makes the series create its next one at once. */
export const seriesAfterApproval: CollectionAfterChangeHook = async ({ context, doc, previousDoc, req }) => {
  if (context?.fromSeries || !doc.series || !doc.approved || previousDoc?.approved) return doc
  try {
    await advanceSeries({ payload: req.payload, req }, Number(relId(doc.series)))
  } catch (err) {
    req.payload.logger.error({ err, msg: `series ${relId(doc.series)}: could not advance after approval` })
  }
  return doc
}

/** A deleted occurrence is remembered by its series, so it is never made again. */
export const seriesAfterDelete: CollectionAfterDeleteHook = async ({ context, doc, req }) => {
  if (context?.projectCascade || context?.seriesCascade || !doc.series || !doc.occurrenceAt) return doc
  const id = Number(relId(doc.series))
  const series = await req.payload.findByID({
    collection: 'series',
    id,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
    select: { exceptions: true },
  })
  if (series)
    await req.payload.update({
      collection: 'series',
      id,
      data: { exceptions: cleanExceptions([...cleanExceptions(series.exceptions), doc.occurrenceAt]) },
      depth: 0,
      overrideAccess: true,
      req,
    })
  return doc
}

/** `series` and `occurrenceAt` of a task or meeting: set by the server only. */
export const occurrenceFields = [
  {
    name: 'series',
    type: 'relationship' as const,
    relationTo: 'series' as const,
    index: true,
    access: { create: () => false, update: () => false },
    admin: { readOnly: true },
  },
  {
    name: 'occurrenceAt',
    type: 'date' as const,
    index: true,
    access: { create: () => false, update: () => false },
    admin: { readOnly: true },
  },
]
