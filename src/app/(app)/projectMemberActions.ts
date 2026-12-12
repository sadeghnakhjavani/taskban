'use server'

import configPromise from '@payload-config'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'

type Result = { error?: string; ok?: boolean }
export type ProjectMemberRole = 'admin' | 'project_member'

/**
 * Adds a workspace member to a project, changes their project role, or removes them (`role` null).
 * Project admins and the workspace owner only; the collection refuses people outside the workspace.
 */
export async function setProjectMember(
  projectId: number,
  memberId: number,
  role: null | ProjectMemberRole,
): Promise<Result> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user || !Number.isInteger(projectId) || !Number.isInteger(memberId)) return { error: 'Unauthorized' }
  if (role !== null && role !== 'admin' && role !== 'project_member') return { error: t('common.error') }
  const payload = await getPayload({ config: configPromise })
  try {
    const project = await payload.findByID({ collection: 'projects', id: projectId, depth: 0, overrideAccess: false, user })
    const rows = (project.members ?? []).map((m) => ({ role: m.role, user: relId(m.user) as number }))
    const others = rows.filter((m) => m.user !== memberId)
    const members = role === null ? others : [...others, { role, user: memberId }]
    await payload.update({ collection: 'projects', id: projectId, data: { members }, overrideAccess: false, user })
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch {
    return { error: t('common.error') }
  }
}
