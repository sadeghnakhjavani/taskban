import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import React, { cache } from 'react'

import { relId, sameId } from '@/access/taskban/roles'
import { BoardView } from '@/components/whiteboard/BoardView'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { sceneOf } from '@/lib/whiteboard'
import { getColleagues } from '@/lib/workspace'

import { pageContext } from '../../session'

const loadBoard = cache(async (id: number) => {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(id)) return null
  const payload = await getPayload({ config: configPromise })
  const board = await payload.findByID({ collection: 'whiteboards', depth: 0, id, overrideAccess: false, user }).catch(() => null)
  // A board in the trash is not opened; restore it from the list first.
  return board && !board.trashedAt ? board : null
})

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const board = await loadBoard(Number((await params).id))
  return { title: board?.title ?? 'Whiteboard' }
}

/** One whiteboard, live: anyone who may read it watches; the owner and edit shares draw. */
export default async function WhiteboardBoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await pageContext()
  const board = await loadBoard(Number((await params).id))
  if (!board) notFound()
  const isOwner = sameId(board.owner, user.id)
  const canEdit = isOwner || (board.shares ?? []).some((s) => sameId(s.user, user.id) && s.permission === 'edit')
  const colleagues = isOwner ? await getColleagues(user) : []

  return (
    <BoardView
      colleagues={colleagues}
      color={board.color ?? 'default'}
      id={board.id}
      initialElements={sceneOf(board.scene).elements}
      isOwner={isOwner}
      key={board.id}
      role={canEdit ? 'edit' : 'view'}
      shares={(board.shares ?? []).map((s) => ({
        permission: s.permission === 'edit' ? 'edit' : 'view',
        user: Number(relId(s.user)),
      }))}
      shareToken={isOwner ? (board.shareToken ?? null) : null}
      title={board.title}
    />
  )
}
