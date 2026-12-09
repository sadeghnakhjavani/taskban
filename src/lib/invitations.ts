import configPromise from '@payload-config'
import { getPayload, type Where } from 'payload'

import { relId } from '@/access/taskban/roles'
import { maskMobile } from '@/lib/mobile/normalize'
import type { Invitation, User } from '@/payload-types'

/** What the app shows of an invitation (names only: no other account fields reach the browser). */
export type InvitationView = {
  createdAt: string
  id: number
  invitedBy: null | string
  mobile: string
  project: null | string
  projectRole: Invitation['projectRole']
  status: Invitation['status']
  workspace: string
}

const nameOf = (value: unknown, field: 'name' | 'title' = 'name'): null | string => {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  return (typeof v[field] === 'string' && (v[field] as string).trim()) || null
}

/**
 * Invitations the user may read (as the invitee, the sender or the workspace owner) matching `where`.
 * The invitee is not in the workspace yet, so the names of the workspace, project and sender are
 * looked up without access, and only those names are returned.
 */
export const loadInvitations = async (user: User, where: Where): Promise<InvitationView[]> => {
  const payload = await getPayload({ config: configPromise })
  const now = new Date().toISOString()
  const { docs } = await payload.find({
    collection: 'invitations',
    depth: 0,
    limit: 100,
    overrideAccess: false,
    sort: '-createdAt',
    user,
    where: { and: [where, { or: [{ expiresAt: { exists: false } }, { expiresAt: { greater_than: now } }] }] },
  })
  if (!docs.length) return []
  const ids = (key: 'invitedBy' | 'project' | 'workspace') =>
    [...new Set(docs.map((d) => relId(d[key])).filter((x): x is number => typeof x === 'number'))]
  const names = async (collection: 'projects' | 'users' | 'workspaces', list: number[]) => {
    if (!list.length) return new Map<number, null | string>()
    const found = await payload.find({
      collection,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: collection === 'users' ? { mobile: true, name: true } : { name: true },
      where: { id: { in: list } },
    })
    return new Map(
      found.docs.map((doc) => {
        const d = doc as { id: number; mobile?: string; name?: null | string }
        return [d.id, nameOf(d) ?? (d.mobile ? maskMobile(d.mobile) : null)] as const
      }),
    )
  }
  const [workspaces, projects, inviters] = await Promise.all([
    names('workspaces', ids('workspace')),
    names('projects', ids('project')),
    names('users', ids('invitedBy')),
  ])
  return docs.map((inv) => {
    const ws = relId(inv.workspace) as number
    const project = relId(inv.project)
    const by = relId(inv.invitedBy)
    return {
      createdAt: inv.createdAt,
      id: inv.id,
      invitedBy: typeof by === 'number' ? (inviters.get(by) ?? null) : null,
      mobile: maskMobile(inv.mobile),
      project: typeof project === 'number' ? (projects.get(project) ?? String(project)) : null,
      projectRole: inv.projectRole,
      status: inv.status,
      workspace: workspaces.get(ws) ?? String(ws),
    }
  })
}

/** Invitations waiting for this user's answer. */
export const myPendingInvitations = (user: User) =>
  loadInvitations(user, { and: [{ user: { equals: user.id } }, { status: { equals: 'pending_invitee' } }] })

/** Open invitations of a workspace (for its owner). */
export const workspaceOpenInvitations = (user: User, workspaceId: number) =>
  loadInvitations(user, {
    and: [{ workspace: { equals: workspaceId } }, { status: { in: ['pending_owner', 'pending_invitee'] } }],
  })
