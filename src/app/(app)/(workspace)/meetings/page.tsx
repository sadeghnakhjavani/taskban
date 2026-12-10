import type { Metadata } from 'next'
import React from 'react'

import { MeetingsView } from '@/components/meetings/MeetingsView'
import { PageHeader } from '@/components/shell/Page'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { loadMeetings } from '@/lib/meetings'
import { loadPlanned } from '@/lib/series'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Meetings' }

/** The active workspace's meetings the user may see (theirs, attended, or all for the owner). */
export default async function MeetingsPage() {
  const { t, user, workspace } = await pageContext()
  const meetings = await loadMeetings(user, { workspaces: [workspace.active.id] })
  // Repeating meetings' sessions not created yet, shown faintly ahead.
  const planned = await loadPlanned(await getPayload({ config: configPromise }), user, {
    kind: 'meeting',
    workspaces: [workspace.active.id],
  })
  return (
    <>
      <PageHeader subtitle={workspace.active.name} title={t('nav.meetings')} />
      <MeetingsView
        meId={user.id}
        meetings={meetings}
        planned={planned}
        people={workspace.teammates.map((p) => ({
          avatarUrl: p.avatarUrl,
          display: p.name?.trim() || p.mobile,
          id: p.id,
          name: p.name,
        }))}
        projects={workspace.projects.map(({ avatarUrl, color, id, name }) => ({ avatarUrl, color, id, name }))}
        workspaceId={workspace.active.id}
      />
    </>
  )
}
