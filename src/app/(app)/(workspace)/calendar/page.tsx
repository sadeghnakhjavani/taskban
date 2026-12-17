import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import {
  MyCalendar,
  type MyCalendarItem,
  type MyCalendarSource,
} from '@/components/calendar/MyCalendar'
import { loadCreateContext } from '@/lib/createContext'
import { loadMeetings } from '@/lib/meetings'
import { cleanCalendarPrefs } from '@/lib/personalTrash'
import { ensureDueSeries, loadPlanned } from '@/lib/series'
import { expandReminder, reminderItem, repeatWindow } from '@/lib/reminders'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'My calendar' }

/** Colours for calendars without one of their own. */
/** Key of the calendar holding my personal reminders. */
const PERSONAL = 'me'
const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#ef4444', '#6366f1']

/**
 * The user's own calendar, whatever workspace is active: their tasks by due day, the meetings
 * they can see and the reminders they made or are mentioned in, from every workspace. Google
 * Calendar events join here later.
 */
export default async function MyCalendarPage() {
  const { t, user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  await ensureDueSeries(payload)
  const asUser = { depth: 0, overrideAccess: false, pagination: false, user } as const
  const [{ meetingWorkspaces, projects, reminderProjects, workspaces }, tasks, meetings, reminders] = await Promise.all([
    loadCreateContext(user),
    payload.find({
      collection: 'tasks',
      ...asUser,
      limit: 1000,
      select: { completed: true, dueDate: true, project: true, status: true, title: true },
      where: {
        and: [
          { assignees: { in: [user.id] } },
          { dueDate: { exists: true } },
          { archived: { not_equals: true } },
        ],
      },
    }),
    loadMeetings(user),
    payload.find({
      collection: 'project-reminders',
      ...asUser,
      // Reminders are personal: only my own.
      where: { and: [{ kind: { equals: 'reminder' } }, { createdBy: { equals: user.id } }] },
    }),
  ])
  const workspaceById = new Map(workspaces.map((w) => [w.id, w]))
  const projectById = new Map(projects.map((p) => [p.id, p]))
  const projectOf = (id: unknown) => projectById.get(Number(relId(id)))
  /** Each project is a calendar; meetings without a project fall in their workspace's. */
  const projectCal = (id: unknown) => `p${Number(relId(id))}`

  // A repeating reminder is listed once per occurrence around today.
  const window = repeatWindow()
  // Repeating tasks assigned to me and repeating meetings: what comes next, drawn faintly.
  const [plannedTasks, plannedMeetings] = await Promise.all([
    loadPlanned(payload, user, { kind: 'task' }),
    loadPlanned(payload, user, { kind: 'meeting' }),
  ])
  const items: MyCalendarItem[] = [
    ...plannedTasks
      .filter((p) => p.assignees.includes(user.id))
      .map((p) => ({
        key: `p${p.seriesId}@${p.at}`,
        kind: 'task' as const,
        planned: true,
        start: p.at,
        sub: projectOf(p.project)?.name ?? null,
        title: p.title,
        calendar: projectCal(p.project),
      })),
    ...plannedMeetings.map((p) => ({
      key: `p${p.seriesId}@${p.at}`,
      kind: 'meeting' as const,
      planned: true,
      plannedMeeting: { at: p.at, seriesId: p.seriesId },
      start: p.at,
      sub: (p.project ? projectOf(p.project)?.name : null) ?? workspaceById.get(p.workspace)?.name ?? null,
      title: p.title,
      calendar: p.project ? projectCal(p.project) : `w${p.workspace}`,
    })),
    ...tasks.docs.map((task) => ({
      done: task.status === 'done' || Boolean(task.completed),
      key: `t${task.id}`,
      kind: 'task' as const,
      start: task.dueDate!,
      sub: projectOf(task.project)?.name ?? null,
      taskId: task.id,
      title: task.title,
      calendar: projectCal(task.project),
    })),
    ...meetings.map((m) => ({
      end: m.end,
      meeting: m,
      key: `m${m.id}`,
      kind: 'meeting' as const,
      start: m.start,
      sub: (m.project ? projectOf(m.project)?.name : null) ?? workspaceById.get(m.workspace)?.name ?? null,
      title: m.title,
      calendar: m.project ? projectCal(m.project) : `w${m.workspace}`,
    })),
    ...reminders.docs
      .flatMap((r) => expandReminder(reminderItem(r), window.from, window.to))
      .map((reminder) => ({
        allDay: reminder.allDay,
        end: reminder.end,
        key: `r${reminder.id}@${reminder.start}`,
        kind: 'reminder' as const,
        reminder,
        start: reminder.start,
        sub: null,
        title: reminder.title,
        calendar: PERSONAL,
      })),
  ]

  // The calendars list: every live project (and any with items), then workspaces holding
  // meetings without a project.
  const used = new Set(items.map((i) => i.calendar))
  const listed: MyCalendarSource[] = [
    { color: '#737373', key: PERSONAL, name: t('mycal.personal') },
    ...projects
      .filter((p) => !p.archived || used.has(`p${p.id}`))
      .sort((a, b) => a.name.localeCompare(b.name, 'fa'))
      .map((p) => ({ color: p.color ?? null, key: `p${p.id}`, name: p.name })),
    ...workspaces
      .filter((w) => used.has(`w${w.id}`))
      .map((w) => ({ color: w.color, key: `w${w.id}`, name: t('mycal.workspaceMeetings', { name: w.name }) })),
  ]
  // Every calendar gets a colour (its own, else one from the palette), and its items wear it.
  const calendars = listed.map((cal, i) => ({ ...cal, color: cal.color || PALETTE[i % PALETTE.length]! }))
  const colorOf = new Map(calendars.map((cal) => [cal.key, cal.color]))
  for (const item of items) item.color = colorOf.get(item.calendar) ?? null

  return (
    <>
      <h1 className="sr-only">{t('nav.calendar')}</h1>
      <MyCalendar
        items={items}
        meId={user.id}
        reminderProjects={reminderProjects}
        calendars={calendars}
        initialPrefs={cleanCalendarPrefs(user.calendarPrefs)}
        workspaceId={workspace.active.id}
        workspaces={meetingWorkspaces}
      />
    </>
  )
}
