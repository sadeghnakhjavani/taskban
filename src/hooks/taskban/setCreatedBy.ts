import type { CollectionBeforeChangeHook } from 'payload'

import { userId } from '@/access/taskban/roles'

/**
 * Server-owned author field: on create it is the current member (client value ignored);
 * on update the original value is always kept.
 */
export const setCreatedBy =
  (field = 'createdBy'): CollectionBeforeChangeHook =>
  ({ context, data, operation, originalDoc, req }) => {
    if (operation === 'create') {
      const uid = userId(req.user)
      // Panel users / system calls (no member) may set it explicitly, as does the series engine
      // (an occurrence is authored by its series' creator, whoever's action made it).
      if (uid && !context?.fromSeries) data[field] = uid
    } else if (originalDoc) {
      data[field] = originalDoc[field]
    }
    return data
  }

/** Keep a field immutable after create. */
export const immutable =
  (...fields: string[]): CollectionBeforeChangeHook =>
  ({ data, operation, originalDoc }) => {
    if (operation === 'update' && originalDoc) {
      for (const f of fields) data[f] = originalDoc[f]
    }
    return data
  }
