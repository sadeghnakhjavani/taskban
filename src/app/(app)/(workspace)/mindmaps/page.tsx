import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { purgeOldPersonalTrash } from '@/lib/personalTrash'
import { getColleagues, mediaUrl } from '@/lib/workspace'

import { pageContext } from '../session'
import { NewMindmap } from './MindmapControls'
import { type MindmapRow, MindmapsTable } from './MindmapsTable'

export const metadata: Metadata = { title: 'Mind maps' }

/** The user's own mind maps and the ones shared with them (a table), and their trash. */
export default async function MindmapsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>
}) {
  const { user } = await pageContext()
  const trash = (await searchParams).view === 'trash'
  const payload = await getPayload({ config: configPromise })
  await purgeOldPersonalTrash(payload, user, 'mindmaps')
  const [colleagues, { docs }, trashed] = await Promise.all([
    getColleagues(user),
    payload.find({
      collection: 'mindmaps',
      depth: 0,
      limit: 500,
      overrideAccess: false,
      select: {
        createdAt: true,
        owner: true,
        preview: true,
        shareToken: true,
        shares: true,
        title: true,
        trashedAt: true,
        updatedAt: true,
      },
      sort: '-updatedAt',
      user,
      where: { trashedAt: { exists: trash } },
    }),
    payload.count({
      collection: 'mindmaps',
      overrideAccess: false,
      user,
      where: { and: [{ owner: { equals: user.id } }, { trashedAt: { exists: true } }] },
    }),
  ])
  // Owners and everyone a map is shared with, for the faces: names and photos only.
  const ids = [
    ...new Set(
      docs
        .flatMap((d) => [d.owner, ...(d.shares ?? []).map((s) => s.user)])
        .map((v) => String(relId(v))),
    ),
  ]
  const found = ids.length
    ? await payload.find({
        collection: 'users',
        depth: 1,
        overrideAccess: true,
        pagination: false,
        select: { avatar: true, name: true },
        where: { id: { in: ids } },
      })
    : { docs: [] }
  const people = new Map(
    found.docs.map((p) => [
      String(p.id),
      { avatarUrl: mediaUrl(p.avatar), id: p.id, name: p.name ?? null },
    ]),
  )
  const rows: MindmapRow[] = docs.map((map) => ({
    createdAt: map.createdAt,
    id: map.id,
    members: [map.owner, ...(map.shares ?? []).map((s) => s.user)].flatMap(
      (v) => people.get(String(relId(v))) ?? [],
    ),
    mine: String(relId(map.owner)) === String(user.id),
    preview: map.preview ?? null,
    shareToken: map.shareToken ?? null,
    shares: (map.shares ?? []).map((s) => ({
      permission: s.permission === 'edit' ? 'edit' : 'view',
      user: Number(relId(s.user)),
    })),
    title: map.title,
    trashedAt: map.trashedAt ?? null,
    updatedAt: map.updatedAt,
  }))

  return (
    <>
      <MindmapsTable colleagues={colleagues} rows={rows} trash={trash} trashCount={trashed.totalDocs} />
      {/* No visible button: the global quick-create FAB (`/mindmaps?new=1`) opens this. */}
      <NewMindmap />
    </>
  )
}
