import type { Metadata } from 'next'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { Board, type BoardList, type BoardMember } from '@/components/board/Board'
import { asPriority } from '@/components/board/priority'
import { DEFAULT_LIST_TITLE } from '@/collections/taskban/Projects'
import { byOrder } from '@/lib/order'

import { loadProject } from './project'

export const metadata: Metadata = { title: 'Board' }

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params
  const { id, locale, payload, project, role, user } = await loadProject(rawId)
  const asUser = { overrideAccess: false, user } as const

  const findLists = () =>
    payload.find({
      collection: 'lists',
      depth: 0,
      pagination: false,
      where: { project: { equals: id } },
      ...asUser,
    })
  let lists = await findLists()
  // Boards made before lists could be archived (or by a script) may have no active list yet.
  if (!lists.docs.some((l) => !l.archived)) {
    await payload.create({
      collection: 'lists',
      data: { project: id, title: DEFAULT_LIST_TITLE[locale], order: 'a0' },
      overrideAccess: true,
      user,
    })
    lists = await findLists()
  }

  const memberIds = (project.members ?? [])
    .map((m) => relId(m.user))
    .filter((x): x is number => typeof x === 'number')
  const [tasks, labels, people] = await Promise.all([
    payload.find({
      collection: 'tasks',
      depth: 0,
      pagination: false,
      select: {
        assignees: true,
        attachments: true,
        checklists: true,
        completed: true,
        createdAt: true,
        dueDate: true,
        labels: true,
        list: true,
        order: true,
        priority: true,
        title: true,
        updatedAt: true,
      },
      where: { and: [{ project: { equals: id } }, { archived: { not_equals: true } }] },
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

  const board: BoardList[] = lists.docs.sort(byOrder).map((list) => ({
    archived: Boolean(list.archived),
    color: list.color ?? null,
    id: list.id,
    tasks: tasks.docs
      .filter((task) => String(relId(task.list)) === String(list.id))
      .map((task) => {
        const items = (task.checklists ?? []).flatMap((c) => c.items ?? [])
        return {
          assignees: ids(task.assignees),
          attachments: (task.attachments ?? []).length,
          checklist: { done: items.filter((i) => i.done).length, total: items.length },
          completed: Boolean(task.completed),
          createdAt: task.createdAt,
          dueDate: task.dueDate ?? null,
          id: task.id,
          labels: ids(task.labels),
          order: task.order,
          priority: asPriority(task.priority),
          title: task.title,
          updatedAt: task.updatedAt,
        }
      }),
    title: list.title,
  }))

  const members: BoardMember[] = people.docs.map((u) => ({
    avatarUrl: typeof u.avatar === 'object' && u.avatar ? (u.avatar.url ?? null) : null,
    id: u.id,
    display: u.name?.trim() || u.mobile,
    name: u.name?.trim() || null,
  }))

  return (
    <Board
      canAddCards={role === 'admin' || role === 'member'}
      canManageLists={role === 'admin'}
      labels={labels.docs.map((l) => ({
        color: l.color,
        createdBy: relId(l.createdBy) as null | number,
        id: l.id,
        name: l.name,
      }))}
      lists={board}
      meId={user.id}
      members={members}
      projectId={id}
    />
  )
}
