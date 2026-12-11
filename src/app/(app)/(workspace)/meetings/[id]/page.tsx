import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { MeetingDetail } from '@/components/meetings/MeetingDetail'
import { toMeetingRow } from '@/lib/meetings'
import { projectAvatars } from '@/lib/workspace'
import type { Media } from '@/payload-types'

import { pageContext } from '../../session'

export const metadata: Metadata = { title: 'Meeting' }

/** One meeting, read as the viewer (404 when they may not see it), with its workspace's people. */
export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id)) notFound()
  const { user } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const doc = await payload
    .findByID({ collection: 'meetings', depth: 0, id, overrideAccess: false, user })
    .catch(() => null)
  // A meeting in the trash is not opened; restore it from the list first.
  if (!doc || doc.trashedAt) notFound()
  const meeting = toMeetingRow(doc)

  const ws = await payload.findByID({
    collection: 'workspaces',
    depth: 0,
    id: meeting.workspace,
    overrideAccess: true,
    select: { members: true, name: true, owner: true },
  })
  const ownerId = Number(relId(ws.owner))
  const peopleIds = [ownerId, ...(ws.members ?? []).map((m) => Number(relId(m.user)))]
  const [people, projects, tasks] = await Promise.all([
    payload.find({
      collection: 'users',
      depth: 1,
      overrideAccess: true,
      pagination: false,
      select: { avatar: true, mobile: true, name: true },
      where: { id: { in: peopleIds } },
    }),
    payload.find({
      collection: 'projects',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { avatar: true, color: true, members: true, name: true },
      user,
      where: { and: [{ workspace: { equals: meeting.workspace } }, { archived: { not_equals: true } }] },
    }),
    meeting.actionItems.some((a) => a.task)
      ? payload.find({
          collection: 'tasks',
          depth: 0,
          overrideAccess: false,
          pagination: false,
          select: { status: true, title: true },
          user,
          where: { id: { in: meeting.actionItems.flatMap((a) => (a.task ? [a.task] : [])) } },
        })
      : { docs: [] },
  ])
  const logos = await projectAvatars(user, projects.docs)
  const project = projects.docs.find((p) => p.id === meeting.project)

  return (
    <MeetingDetail
      canDelete={meeting.createdBy === user.id || ownerId === user.id}
      meId={user.id}
      meeting={meeting}
      people={people.docs.map((p) => ({
        avatarUrl: typeof p.avatar === 'object' && p.avatar ? ((p.avatar as Media).url ?? null) : null,
        display: p.name?.trim() || p.mobile,
        id: p.id,
        name: p.name ?? null,
      }))}
      projectMembers={(project?.members ?? []).map((m) => Number(relId(m.user)))}
      projects={projects.docs.map((p) => ({
        avatarUrl: logos.get(String(relId(p.avatar))) ?? null,
        color: p.color ?? null,
        id: p.id,
        name: p.name,
      }))}
      shareToken={doc.shareToken ?? null}
      tasks={tasks.docs.map((task) => ({ id: task.id, status: task.status ?? 'todo', title: task.title }))}
      workspaceName={ws.name}
    />
  )
}
