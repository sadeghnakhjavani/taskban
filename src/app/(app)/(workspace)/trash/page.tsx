import configPromise from '@payload-config'
import { Trash2 } from 'lucide-react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import React from 'react'

import { isWorkspaceOwner } from '@/access/taskban/roles'
import { TRASH_DAYS } from '@/collections/taskban/Projects'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { mediaUrl } from '@/lib/workspace'

import { pageContext } from '../session'
import { TrashList } from './TrashList'

export const metadata: Metadata = { title: 'Trash' }

const DAY = 24 * 60 * 60 * 1000

/** The active workspace's trashed projects (its owner only). Expired ones are purged on the way in. */
export default async function TrashPage() {
  const { t, workspace } = await pageContext()
  if (!isWorkspaceOwner(workspace.active.role)) redirect('/projects')
  const payload = await getPayload({ config: configPromise })

  const cutoff = new Date(Date.now() - TRASH_DAYS * DAY).toISOString()
  const expired = await payload.find({
    collection: 'projects',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { and: [{ workspace: { equals: workspace.active.id } }, { trashedAt: { less_than: cutoff } }] },
  })
  for (const doc of expired.docs) {
    await payload.delete({ collection: 'projects', id: doc.id, overrideAccess: true }).catch(() => null)
  }

  const { docs } = await payload.find({
    collection: 'projects',
    depth: 1,
    overrideAccess: true,
    pagination: false,
    sort: '-trashedAt',
    where: { and: [{ workspace: { equals: workspace.active.id } }, { trashedAt: { exists: true } }] },
  })
  const projects = docs.map((p) => ({
    avatarUrl: mediaUrl(p.avatar),
    daysLeft: Math.max(0, Math.ceil((new Date(p.trashedAt!).getTime() + TRASH_DAYS * DAY - Date.now()) / DAY)),
    id: p.id,
    name: p.name,
  }))

  return (
    <>
      <PageHeader back={{ href: '/projects', label: t('board.back') }} subtitle={t('trash.subtitle', { days: TRASH_DAYS })} title={t('trash.title')} />
      {projects.length ? <TrashList projects={projects} /> : <EmptyState icon={Trash2} text={t('trash.empty')} />}
    </>
  )
}
