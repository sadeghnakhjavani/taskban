import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { toMeetingRow } from '@/lib/meetings'
import { projectAvatars } from '@/lib/workspace'
import type { Media, User } from '@/payload-types'

/** One meeting as `user` sees it, with its workspace's people: the page's and the overlay's data. */
export const loadMeeting = async (user: User, id: number) => {
  const payload = await getPayload({ config: configPromise })
  const doc = await payload
    .findByID({ collection: 'meetings', depth: 0, id, overrideAccess: false, user })
    .catch(() => null)
  // A meeting in the trash is not opened; restore it from the list first.
  if (!doc || doc.trashedAt) return null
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

  return {
    canDelete: meeting.createdBy === user.id || ownerId === user.id,
    meId: user.id,
    meeting,
    people: people.docs.map((p) => ({
      avatarUrl: typeof p.avatar === 'object' && p.avatar ? ((p.avatar as Media).url ?? null) : null,
      display: p.name?.trim() || p.mobile,
      id: p.id,
      name: p.name ?? null,
    })),
    projectMembers: (project?.members ?? []).map((m) => Number(relId(m.user))),
    projects: projects.docs.map((p) => ({
      avatarUrl: logos.get(String(relId(p.avatar))) ?? null,
      color: p.color ?? null,
      id: p.id,
      name: p.name,
    })),
    shareToken: doc.shareToken ?? null,
    tasks: tasks.docs.map((task) => ({ id: task.id, status: task.status ?? 'todo', title: task.title })),
    workspaceName: ws.name,
  }
}
