import type { PayloadRequest } from 'payload'

import { isOrgAdmin, isPanelUser, isUser, orgRole, userId } from './roles'

/** What a free-plan (`guest`) account may create. Inside its own project it is project admin. */
export const FREE_PLAN = { notes: 3, projects: 1 } as const

export const isGuest = (user: PayloadRequest['user']) => orgRole(user) === 'guest'

const owned = async (req: PayloadRequest, collection: 'notes' | 'projects') => {
  const uid = userId(req.user)
  if (!uid) return 0
  const { totalDocs } = await req.payload.count({
    collection,
    overrideAccess: true,
    req,
    where: { [collection === 'notes' ? 'owner' : 'createdBy']: { equals: uid } },
  })
  return totalDocs
}

/** Projects: org owner/admin always; a free-plan user while under the quota. */
export const canCreateProject = async (req: PayloadRequest): Promise<boolean> => {
  if (isOrgAdmin(req.user)) return true
  if (!isUser(req.user) || !isGuest(req.user)) return false
  return (await owned(req, 'projects')) < FREE_PLAN.projects
}

/** Notes: staff unlimited; a free-plan user up to the quota (with or without a project). */
export const canCreateNote = async (req: PayloadRequest): Promise<boolean> => {
  if (isPanelUser(req.user)) return true
  if (!isUser(req.user)) return false
  if (!isGuest(req.user)) return true
  return (await owned(req, 'notes')) < FREE_PLAN.notes
}

/** Usage against the free plan, for the UI. */
export const freePlanUsage = async (req: PayloadRequest) => ({
  notes: await owned(req, 'notes'),
  projects: await owned(req, 'projects'),
})
