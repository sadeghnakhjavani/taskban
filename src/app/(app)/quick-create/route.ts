import configPromise from '@payload-config'
import { getPayload } from 'payload'

import type { MeetingWorkspace } from '@/components/meetings/MeetingDialog'
import type { ReminderProject } from '@/components/calendar/MyCalendar'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { loadCreateContext } from '@/lib/createContext'
import type { NoteLabelDTO } from '@/lib/noteTypes'
import { type Colleague, getColleagues, getWorkspace } from '@/lib/workspace'

/** Everything the "+" menu's forms need, so they open over whatever page the user is on. */
export type QuickCreateContext = {
  canCreateNote: boolean
  colleagues: Colleague[]
  me: Colleague
  noteLabels: NoteLabelDTO[]
  /** Live projects, for a task or a meeting. */
  projects: ReminderProject[]
  whiteboardProjects: { id: number; name: string }[]
  /** The workspace the user is in: a new meeting goes there, as on the meetings page. */
  workspaceId: number
  workspaces: MeetingWorkspace[]
}

/** A plain request rather than a server action: those run one at a time and would hold up the form. */
export async function GET() {
  const user = await getCurrentUser()
  if (!user) return Response.json(null, { status: 401 })
  const payload = await getPayload({ config: configPromise })
  const [targets, workspace, colleagues, labels] = await Promise.all([
    loadCreateContext(user),
    getWorkspace(user),
    getColleagues(user),
    payload.find({
      collection: 'note-labels',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      sort: 'name',
      user,
    }),
  ])
  const context: QuickCreateContext = {
    canCreateNote: workspace.canCreateNote,
    colleagues,
    me: {
      avatarUrl: typeof user.avatar === 'object' && user.avatar ? (user.avatar.url ?? null) : null,
      id: user.id,
      mobile: user.mobile,
      name: user.name ?? null,
    },
    noteLabels: labels.docs.map((l) => ({ id: l.id, name: l.name })),
    projects: Object.values(targets.reminderProjects).filter((p) => !p.archived),
    whiteboardProjects: workspace.projects.map((p) => ({ id: p.id, name: p.name })),
    workspaceId: workspace.active.id,
    workspaces: targets.meetingWorkspaces,
  }
  return Response.json(context, { headers: { 'Cache-Control': 'private, no-store' } })
}
