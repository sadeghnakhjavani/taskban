import type { Metadata } from 'next'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { Board, type BoardMember, type BoardTask } from '@/components/board/Board'
import { asPriority } from '@/components/board/priority'
import { asStatus } from '@/components/board/status'

import { loadProject } from './project'
import { ensureDueSeries } from '@/lib/series'

export const metadata: Metadata = { title: 'Board' }

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params
  const { id, payload, project, role, user } = await loadProject(rawId)
  const asUser = { overrideAccess: false, user } as const
  await ensureDueSeries(payload)

  const memberIds = (project.members ?? [])
    .map((m) => relId(m.user))
    .filter((x): x is number => typeof x === 'number')
  const [tasks, labels, people] = await Promise.all([
    payload.find({
      collection: 'tasks',
      depth: 0,
      pagination: false,
      select: {
        approvals: true,
        approved: true,
        approvers: true,
        archived: true,
        assignees: true,
        attachments: true,
        checklists: true,
        completed: true,
        cover: true,
        createdAt: true,
        createdBy: true,
        dueDate: true,
        labels: true,
        order: true,
        pinned: true,
        priority: true,
        series: true,
        status: true,
        title: true,
        updatedAt: true,
      },
      // Archived cards come too: each column can show them on request.
      where: { project: { equals: id } },
      ...asUser,
    }),
    payload.find({
      collection: 'labels',
      depth: 0,
      pagination: false,
      where: { project: { equals: id } },
      ...asUser,
    }),
    // Fellow members' names and photos only (no other account fields reach the browser).
    memberIds.length
      ? payload.find({
          collection: 'users',
          depth: 1,
          overrideAccess: true,
          pagination: false,
          select: { avatar: true, mobile: true, name: true },
          where: { id: { in: memberIds } },
        })
      : { docs: [] },
  ])

  const ids = (value: unknown) =>
    ((value ?? []) as unknown[]).map(relId).filter((x): x is number => typeof x === 'number')

  // Cover images: the file's address, so cards show them without another request per card.
  const coverIds = [...new Set(tasks.docs.map((task) => relId(task.cover)).filter((x): x is number => typeof x === 'number'))]
  const covers = new Map<number, string>()
  if (coverIds.length) {
    const media = await payload.find({
      collection: 'media',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { filename: true, url: true },
      where: { id: { in: coverIds } },
    })
    for (const m of media.docs) {
      const url = m.url || (m.filename ? `/api/media/file/${encodeURIComponent(m.filename)}` : null)
      if (url) covers.set(m.id, url)
    }
  }

  const board: BoardTask[] = tasks.docs.map((task) => {
    const items = (task.checklists ?? []).flatMap((c) => c.items ?? [])
    return {
      approvals: ids(task.approvals),
      approved: Boolean(task.approved),
      approvers: ids(task.approvers),
      archived: Boolean(task.archived),
      assignees: ids(task.assignees),
      attachments: (task.attachments ?? []).length,
      checklist: { done: items.filter((i) => i.done).length, total: items.length },
      completed: task.status === 'done',
      cover: covers.get(relId(task.cover) as number) ?? null,
      createdAt: task.createdAt,
      createdBy: relId(task.createdBy) as null | number,
      dueDate: task.dueDate ?? null,
      repeats: Boolean(task.series),
      id: task.id,
      labels: ids(task.labels),
      order: task.order,
      pinned: Boolean(task.pinned),
      priority: asPriority(task.priority),
      status: asStatus(task.status),
      title: task.title,
      updatedAt: task.updatedAt,
    }
  })

  const members: BoardMember[] = people.docs.map((u) => ({
    avatarUrl: typeof u.avatar === 'object' && u.avatar ? (u.avatar.url ?? null) : null,
    id: u.id,
    display: u.name?.trim() || u.mobile,
    name: u.name?.trim() || null,
  }))

  return (
    <Board
      canAddCards={role === 'admin' || role === 'project_member'}
      isAdmin={role === 'admin'}
      labels={labels.docs.map((l) => ({
        color: l.color,
        createdBy: relId(l.createdBy) as null | number,
        id: l.id,
        name: l.name,
      }))}
      meId={user.id}
      members={members}
      projectId={id}
      tasks={board}
    />
  )
}
