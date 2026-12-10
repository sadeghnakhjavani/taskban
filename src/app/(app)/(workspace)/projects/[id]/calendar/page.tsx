import type { Metadata } from 'next'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { canWriteInProject } from '@/access/taskban/projectAccess'
import { loadTaskRows } from '@/app/(app)/taskRows'
import { ProjectCalendar } from '@/components/calendar/ProjectCalendar'
import { birthdayOf } from '@/lib/calendar'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Calendar' }

/** The project's cards, reminders, holidays and birthdays by day. Read as the viewer. */
export default async function ProjectCalendarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, payload, role, user } = await loadProject((await params).id)
  const [rows, reminders] = await Promise.all([
    loadTaskRows(payload, user, id),
    payload.find({
      collection: 'project-reminders',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      user,
      // The project's own reminders and the app-wide entries (holidays).
      where: { or: [{ project: { equals: id } }, { project: { exists: false } }] },
    }),
  ])

  // Members' birthdays: only the month and day leave the server.
  const memberIds = rows.members.map((m) => m.id)
  const born = memberIds.length
    ? await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        pagination: false,
        select: { birthDate: true },
        where: { and: [{ id: { in: memberIds } }, { birthDate: { exists: true } }] },
      })
    : { docs: [] }
  const birthdays = born.docs.flatMap((u) => {
    const member = rows.members.find((m) => m.id === u.id)
    return member && u.birthDate
      ? [{ ...birthdayOf(u.birthDate), id: u.id, name: member.display }]
      : []
  })

  return (
    <ProjectCalendar
      {...rows}
      birthdays={birthdays}
      canEdit={canWriteInProject(role)}
      reminders={reminders.docs.map((e) => ({
        allDay: Boolean(e.allDay),
        createdBy: relId(e.createdBy) as null | number,
        description: e.description ?? null,
        end: e.end ?? null,
        holiday: e.kind === 'holiday',
        id: e.id,
        mentions: (e.mentions ?? []).map((m) => relId(m) as number),
        project: relId(e.project) as null | number,
        start: e.start,
        title: e.title,
      }))}
      isAdmin={role === 'admin'}
      projectId={id}
    />
  )
}
