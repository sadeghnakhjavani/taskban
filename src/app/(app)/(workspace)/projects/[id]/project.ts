import configPromise from '@payload-config'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { isOrgAdmin, relId } from '@/access/taskban/roles'

import { pageContext } from '../../session'

/**
 * The project behind /projects/[id]/…, read as the signed-in user (404 when they cannot see it),
 * with their role in it. Cached per request, so the layout and the page share one lookup.
 */
export const loadProject = cache(async (rawId: string) => {
  const id = Number(rawId)
  if (!Number.isInteger(id)) notFound()

  const ctx = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const project = await payload
    .findByID({ collection: 'projects', id, depth: 0, overrideAccess: false, user: ctx.user })
    .catch(() => null)
  if (!project) notFound()

  const role = isOrgAdmin(ctx.user)
    ? 'admin'
    : (project.members?.find((m) => String(relId(m.user)) === String(ctx.user.id))?.role ?? 'viewer')

  return { ...ctx, id, payload, project, role }
})
