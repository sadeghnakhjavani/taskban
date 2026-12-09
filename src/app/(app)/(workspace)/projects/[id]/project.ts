import configPromise from '@payload-config'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { isWorkspaceOwner, relId, type ProjectRole } from '@/access/taskban/roles'
import { workspaceRoleOf } from '@/lib/workspace'

import { pageContext } from '../../session'

/**
 * The project behind /projects/[id]/…, read as the signed-in user (404 when they cannot see it),
 * with their role in it (the workspace's owner runs every project in it). Cached per request, so
 * the layout and the page share one lookup.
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

  const workspaceRole = await workspaceRoleOf(ctx.user, project.workspace)
  const row = project.members?.find((m) => String(relId(m.user)) === String(ctx.user.id))
  const role: ProjectRole = isWorkspaceOwner(workspaceRole) || row?.role === 'admin' ? 'admin' : 'project_member'

  return { ...ctx, id, payload, project, role, workspaceRole }
})
