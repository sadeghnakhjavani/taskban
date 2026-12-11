import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { PublicMindmap } from '@/components/mindmap/PublicMindmap'
import { mindmapDoc } from '@/lib/mindmapDoc'

/** A token as `setMindmapLink` makes it: 24 URL-safe characters. */
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/

/** The shared mind map, or null when the link is wrong, turned off, or the map is in the trash. */
const loadShared = cache(async (token: string) => {
  if (!TOKEN.test(token)) return null
  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'mindmaps',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    select: { data: true, title: true },
    where: { and: [{ shareToken: { equals: token } }, { trashedAt: { exists: false } }] },
  })
  return docs[0] ?? null
})

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const map = await loadShared((await params).token)
  return { robots: { follow: false, index: false }, title: map?.title ?? 'Mind map' }
}

/** A mind map anyone with its public link sees; no sign-in, nothing editable. */
export default async function PublicMindmapPage({ params }: { params: Promise<{ token: string }> }) {
  const map = await loadShared((await params).token)
  if (!map) notFound()
  return <PublicMindmap doc={mindmapDoc(map.data, map.title)} title={map.title} />
}
