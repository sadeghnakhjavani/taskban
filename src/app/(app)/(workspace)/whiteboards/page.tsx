import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { relId, sameId } from '@/access/taskban/roles'
import { purgeOldPersonalTrash } from '@/lib/personalTrash'
import { getColleagues, mediaUrl } from '@/lib/workspace'

import { pageContext } from '../session'
import { NewWhiteboard } from './WhiteboardControls'
import { type WhiteboardRow, WhiteboardsTable } from './WhiteboardsTable'

export const metadata: Metadata = { title: 'Whiteboard' }

/** The user's own whiteboards and the ones shared with them (a table), and their trash. */
export default async function WhiteboardsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>
}) {
  const { user, workspace } = await pageContext()
  const trash = (await searchParams).view === 'trash'
  const payload = await getPayload({ config: configPromise })
  await purgeOldPersonalTrash(payload, user, 'whiteboards')
  const [colleagues, { docs }, trashed] = await Promise.all([
    getColleagues(user),
    payload.find({
      collection: 'whiteboards',
      depth: 0,
      limit: 500,
      overrideAccess: false,
      select: {
        createdAt: true,
        owner: true,
        preview: true,
        project: true,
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
      collection: 'whiteboards',
      overrideAccess: false,
      user,
      where: { and: [{ owner: { equals: user.id } }, { trashedAt: { exists: true } }] },
    }),
  ])
  // Owners and everyone a board is shared with, for the faces: names and photos only (mobile
  // numbers are not loaded: people a board is shared with need not know each other).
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
  const rows: WhiteboardRow[] = docs.map((board) => {
    const mine = sameId(board.owner, user.id)
    const myShare = (board.shares ?? []).find((s) => sameId(s.user, user.id))
    return {
      canEdit: mine || myShare?.permission === 'edit',
      createdAt: board.createdAt,
      id: board.id,
      members: [board.owner, ...(board.shares ?? []).map((s) => s.user)].flatMap(
        (v) => people.get(String(relId(v))) ?? [],
      ),
      mine,
      preview: board.preview ?? null,
      project: (() => {
        const p = workspace.projects.find((x) => sameId(x.id, relId(board.project)))
        return p ? { avatarUrl: p.avatarUrl, color: p.color, name: p.name } : null
      })(),
      shareToken: board.shareToken ?? null,
      shares: (board.shares ?? []).map((s) => ({
        permission: s.permission === 'edit' ? ('edit' as const) : ('view' as const),
        user: Number(relId(s.user)),
      })),
      title: board.title,
      trashedAt: board.trashedAt ?? null,
      updatedAt: board.updatedAt,
    }
  })

  return (
    <>
      <WhiteboardsTable
        colleagues={colleagues}
        rows={rows}
        trash={trash}
        trashCount={trashed.totalDocs}
      />
      {/* No visible button: the global quick-create FAB (`/whiteboards?new=1`) opens this. */}
      <NewWhiteboard projects={workspace.projects.map((p) => ({ id: p.id, name: p.name }))} />
    </>
  )
}
