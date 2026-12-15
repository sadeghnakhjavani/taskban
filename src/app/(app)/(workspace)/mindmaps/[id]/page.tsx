import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import React, { cache } from 'react'

import { relId, sameId } from '@/access/taskban/roles'
import { MindmapScreen } from '@/components/mindmap/MindmapScreen'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { mindmapDoc } from '@/lib/mindmapDoc'
import { getColleagues } from '@/lib/workspace'

import { pageContext } from '../../session'

const loadMap = cache(async (id: number) => {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(id)) return null
  const payload = await getPayload({ config: configPromise })
  const map = await payload.findByID({ collection: 'mindmaps', depth: 0, id, overrideAccess: false, user }).catch(() => null)
  // A map in the trash is not opened; restore it from the list first.
  return map && !map.trashedAt ? map : null
})

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const map = await loadMap(Number((await params).id))
  return { title: map?.title ?? 'Mind map' }
}

/** One mind map, full screen: the owner and edit shares change it, view shares only look. */
export default async function MindmapPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await pageContext()
  const map = await loadMap(Number((await params).id))
  if (!map) notFound()
  const isOwner = sameId(map.owner, user.id)
  const canEdit = isOwner || (map.shares ?? []).some((s) => sameId(s.user, user.id) && s.permission === 'edit')
  const colleagues = isOwner ? await getColleagues(user) : []

  return (
    <MindmapScreen
      canEdit={canEdit}
      colleagues={colleagues}
      doc={mindmapDoc(map.data, map.title)}
      hasPreview={Boolean(map.preview)}
      id={map.id}
      isOwner={isOwner}
      key={map.id}
      shareToken={map.shareToken ?? null}
      shares={(map.shares ?? []).map((s) => ({
        permission: s.permission === 'edit' ? 'edit' : 'view',
        user: Number(relId(s.user)),
      }))}
      title={map.title}
      version={map.version ?? 1}
    />
  )
}
