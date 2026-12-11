import type { Metadata } from 'next'
import React from 'react'

import { MeetingsView } from '@/components/meetings/MeetingsView'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { loadMeetings } from '@/lib/meetings'
import { purgeOldMeetingTrash } from '@/lib/personalTrash'
import { loadPlanned } from '@/lib/series'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Meetings' }

/** The active workspace's meetings the user may see (theirs, attended, or all for the owner). */
export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { user, workspace } = await pageContext()
  const trash = (await searchParams).view === 'trash'
  const payload = await getPayload({ config: configPromise })
  await purgeOldMeetingTrash(payload, workspace.active.id)
  const meetings = await loadMeetings(user, { trashed: trash, workspaces: [workspace.active.id] })
  const trashed = await payload.count({
    collection: 'meetings',
    overrideAccess: false,
    user,
    where: { and: [{ workspace: { equals: workspace.active.id } }, { trashedAt: { exists: true } }] },
  })
  // The creator and the workspace owner trash and share a meeting by link; the table shows the
  // public token only for those.
  const owner = workspace.active.role === 'owner'
  const mayManage = meetings.filter((m) => owner || m.createdBy === user.id).map((m) => m.id)
  const tokens = mayManage.length
    ? await payload.find({
        collection: 'meetings',
        depth: 0,
        limit: mayManage.length,
        overrideAccess: true,
        pagination: false,
        select: { shareToken: true },
        where: { id: { in: mayManage } },
      })
    : { docs: [] }
  const manageable: Record<number, null | string> = Object.fromEntries(mayManage.map((id) => [id, null]))
  for (const doc of tokens.docs) manageable[doc.id] = doc.shareToken ?? null
  // Repeating meetings' sessions not created yet, shown faintly ahead.
  const planned = await loadPlanned(payload, user, {
    kind: 'meeting',
    workspaces: [workspace.active.id],
  })
  return (
    <>
      <MeetingsView
        manageable={manageable}
        meId={user.id}
        meetings={meetings}
        planned={planned}
        people={workspace.teammates.map((p) => ({
          avatarUrl: p.avatarUrl,
          display: p.name?.trim() || p.mobile,
          id: p.id,
          name: p.name,
        }))}
        projects={workspace.projects.map(({ avatarUrl, color, id, name }) => ({
          avatarUrl,
          color,
          id,
          name,
        }))}
        trash={trash}
        trashCount={trashed.totalDocs}
        workspaceId={workspace.active.id}
        workspaceName={workspace.active.name}
      />
    </>
  )
}
