import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import React, { cache } from 'react'

import { PublicBoard } from '@/components/whiteboard/PublicBoard'
import { sceneOf } from '@/lib/whiteboard'

/** A token as `setWhiteboardLink` makes it: 24 URL-safe characters. */
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/

/** The shared board, or null when the link is wrong or was turned off. */
const loadShared = cache(async (token: string) => {
  if (!TOKEN.test(token)) return null
  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'whiteboards',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    select: { color: true, scene: true, title: true },
    where: { and: [{ shareToken: { equals: token } }, { trashedAt: { exists: false } }] },
  })
  return docs[0] ?? null
})

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const board = await loadShared((await params).token)
  return { robots: { follow: false, index: false }, title: board?.title ?? 'Whiteboard' }
}

/** A whiteboard anyone with its public link watches live; no sign-in, nothing editable. */
export default async function PublicWhiteboardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const board = await loadShared(token)
  if (!board) notFound()
  return <PublicBoard color={board.color ?? 'default'} initialElements={sceneOf(board.scene).elements} title={board.title} token={token} />
}
