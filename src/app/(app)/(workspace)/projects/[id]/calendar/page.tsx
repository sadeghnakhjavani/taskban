import type { Metadata } from 'next'
import React from 'react'

import { canWriteInProject } from '@/access/taskban/projectAccess'
import { loadTaskRows } from '@/app/(app)/taskRows'
import { ProjectCalendar } from '@/components/calendar/ProjectCalendar'
import { birthdayOf } from '@/lib/calendar'
import { expandReminder, reminderItem, repeatWindow } from '@/lib/reminders'
import { ensureDueSeries, loadPlanned } from '@/lib/series'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Calendar' }

/** The project's cards, holidays and birthdays by day. Read as the viewer. */
export default async function ProjectCalendarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, payload, project, role, user } = await loadProject((await params).id)
  // Due occurrences first, so a planned one is never drawn beside its real card.
  await ensureDueSeries(payload)
  const [rows, reminders, planned] = await Promise.all([
    loadTaskRows(payload, user, id),
    payload.find({
      collection: 'project-reminders',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      user,
      // Reminders are personal and not drawn here; only the app-wide entries (holidays) are.
      where: { kind: { equals: 'holiday' } },
    }),
    loadPlanned(payload, user, { kind: 'task', projects: [id] }),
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

  // A repeating reminder is drawn once per occurrence around today.
  const { from, to } = repeatWindow()
  const items = reminders.docs.flatMap((doc) => expandReminder(reminderItem(doc), from, to))

  return (
    <ProjectCalendar
      {...rows}
      birthdays={birthdays}
      canEdit={canWriteInProject(role)}
      planned={planned}
      reminders={items}
      isAdmin={role === 'admin'}
      projectId={id}
      projectName={project.name}
      color={project.color ?? null}
    />
  )
}
