import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import type { ReminderProject } from '@/components/calendar/MyCalendar'
import { getMemberships, projectAvatars } from '@/lib/workspace'
import type { Media, User } from '@/payload-types'

/**
 * What the task and meeting forms need wherever they open (the calendar, the "+" menu): the
 * user's projects with their people and labels, and their workspaces, from every workspace.
 */
export const loadCreateContext = async (user: User) => {
  const payload = await getPayload({ config: configPromise })
  const asUser = { depth: 0, overrideAccess: false, pagination: false, user } as const
  const [workspaces, projects] = await Promise.all([
    getMemberships(user),
    payload.find({
      collection: 'projects',
      ...asUser,
      select: { archived: true, avatar: true, color: true, members: true, name: true, workspace: true },
    }),
  ])
  const projectIds = projects.docs.map((p) => p.id)
  const [logos, workspaceDocs, labelRows] = await Promise.all([
    projectAvatars(user, projects.docs),
    payload.find({
      collection: 'workspaces',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { members: true, owner: true },
      where: { id: { in: workspaces.map((w) => w.id) } },
    }),
    projectIds.length
      ? payload.find({ collection: 'labels', ...asUser, where: { project: { in: projectIds } } })
      : { docs: [] },
  ])
  const logoOf = (p: (typeof projects.docs)[number]) => ({
    avatarUrl: logos.get(String(relId(p.avatar))) ?? null,
    color: p.color ?? null,
  })

  // People of the user's workspaces and projects, so the forms can offer them.
  const workspacePeople = new Map(
    workspaceDocs.docs.map((w) => [
      w.id,
      [Number(relId(w.owner)), ...(w.members ?? []).map((m) => Number(relId(m.user)))],
    ]),
  )
  const memberIds = [
    ...new Set([
      ...[...workspacePeople.values()].flat(),
      ...projects.docs.flatMap((p) => (p.members ?? []).map((m) => Number(relId(m.user)))),
    ]),
  ]
  const people = memberIds.length
    ? await payload.find({
        collection: 'users',
        depth: 1,
        overrideAccess: true,
        pagination: false,
        select: { avatar: true, mobile: true, name: true },
        where: { id: { in: memberIds } },
      })
    : { docs: [] }
  const personById = new Map(
    people.docs.map((p) => [
      p.id,
      {
        avatarUrl: typeof p.avatar === 'object' && p.avatar ? ((p.avatar as Media).url ?? null) : null,
        display: p.name?.trim() || p.mobile,
        id: p.id,
        name: p.name ?? null,
      },
    ]),
  )
  const labelsByProject = new Map<number, ReminderProject['labels']>()
  for (const l of labelRows.docs) {
    const pid = Number(relId(l.project))
    labelsByProject.set(pid, [
      ...(labelsByProject.get(pid) ?? []),
      { color: l.color, createdBy: l.createdBy as null | number | undefined, id: l.id, name: l.name },
    ])
  }

  const workspaceById = new Map(workspaces.map((w) => [w.id, w]))
  const reminderProjects: Record<number, ReminderProject> = {}
  for (const project of projects.docs) {
    const row = project.members?.find((m) => Number(relId(m.user)) === user.id)
    const owner = workspaceById.get(Number(relId(project.workspace)))?.role === 'owner'
    reminderProjects[project.id] = {
      archived: Boolean(project.archived),
      id: project.id,
      labels: labelsByProject.get(project.id) ?? [],
      workspace: Number(relId(project.workspace)),
      name: project.name,
      ...logoOf(project),
      isAdmin: owner || row?.role === 'admin',
      members: (project.members ?? []).flatMap((m) => personById.get(Number(relId(m.user))) ?? []),
    }
  }
  const meetingWorkspaces = workspaces.map((w) => ({
    id: w.id,
    name: w.name,
    owner: w.role === 'owner',
    people: (workspacePeople.get(w.id) ?? []).flatMap((id) => personById.get(id) ?? []),
    projects: projects.docs
      .filter((p) => !p.archived && Number(relId(p.workspace)) === w.id)
      .map((p) => ({ id: p.id, name: p.name, ...logoOf(p) })),
  }))

  return { meetingWorkspaces, projects: projects.docs, reminderProjects, workspaces }
}
