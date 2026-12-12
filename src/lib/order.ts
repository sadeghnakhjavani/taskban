import { generateKeyBetween } from 'fractional-indexing'
import type { CollectionSlug, PayloadRequest, Where } from 'payload'

/**
 * Board order keys are fractional indexes ('a0', 'a1', 'a0V', …). They mix upper and lower case,
 * which Postgres' locale collation does not sort byte-wise, so always compare them in JS.
 */
export const byOrder = <T extends { order?: null | string }>(a: T, b: T) => {
  const x = a.order ?? ''
  const y = b.order ?? ''
  return x < y ? -1 : x > y ? 1 : 0
}

/** A key after every existing one in `where` (append to the end). */
export const orderAfterLast = async (
  req: PayloadRequest,
  collection: Extract<CollectionSlug, 'tasks'>,
  where: Where,
) => {
  const { docs } = await req.payload.find({
    collection,
    where,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { order: true },
    req,
  })
  const last = (docs as { order?: null | string }[]).sort(byOrder).at(-1)?.order
  try {
    return generateKeyBetween(last || null, null)
  } catch {
    // A hand-written key that is not a valid fractional index: start a fresh one after it.
    return `${last}V`
  }
}

/** A key before every existing one in `where` (a new card joins at the top of its column). */
export const orderBeforeFirst = async (
  req: PayloadRequest,
  collection: Extract<CollectionSlug, 'tasks'>,
  where: Where,
) => {
  const { docs } = await req.payload.find({
    collection,
    where,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { order: true },
    req,
  })
  const first = (docs as { order?: null | string }[]).sort(byOrder)[0]?.order
  try {
    return generateKeyBetween(null, first || null)
  } catch {
    // A hand-written key that is not a valid fractional index: fall back to the end.
    return orderAfterLast(req, collection, where)
  }
}
