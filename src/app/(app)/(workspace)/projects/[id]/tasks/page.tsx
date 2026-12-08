import type { Metadata } from 'next'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import type { BoardMember } from '@/components/board/Board'
import { ProjectTasks } from '@/components/board/ProjectTasks'
import { asPriority } from '@/components/board/priority'
import { byOrder } from '@/lib/order'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Tasks' }

type RichNode = { children?: RichNode[]; text?: string }

/** A rich-text (Lexical) description as plain text, paragraphs joined by spaces. */
const plainText = (doc: unknown): string => {
  const flat = (node: RichNode): string => node.text ?? (node.children ?? []).map(flat).join(' ')
  const root = (doc as { root?: RichNode } | null)?.root
  return root ? flat(root).replace(/\s+/g, ' ').trim() : ''
}

/**
 * Every card on the project's board (open and done, in active columns) as one searchable,
 * filterable list. Read as the viewer, like the board.
 */
export default async function ProjectTasksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, payload, project, user } = await loadProject((await params).id)
  const asUser = { overrideAccess: false, user } as const

  const memberIds = (project.members ?? [])
    .map((m) => relId(m.user))
    .filter((x): x is number => typeof x === 'number')
  const [lists, tasks, labels, people] = await Promise.all([
    payload.find({
      collection: 'lists',
      depth: 0,
      pagination: false,
      where: { and: [{ project: { equals: id } }, { archived: { not_equals: true } }] },
      ...asUser,
    }),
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
        description: true,
        dueDate: true,
        labels: true,
        list: true,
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
  // Cards in archived columns are off the board too, so they stay off this list.
  const active = new Set(lists.docs.map((l) => l.id))

  const members: BoardMember[] = people.docs.map((u) => ({
    avatarUrl: typeof u.avatar === 'object' && u.avatar ? (u.avatar.url ?? null) : null,
    display: u.name?.trim() || u.mobile,
    id: u.id,
    name: u.name?.trim() || null,
  }))

  return (
    <ProjectTasks
      labels={labels.docs.map((l) => ({ color: l.color, id: l.id, name: l.name }))}
      lists={lists.docs
        .sort(byOrder)
        .map((l) => ({ color: l.color ?? null, id: l.id, title: l.title }))}
      meId={user.id}
      members={members}
      tasks={tasks.docs
        .filter((task) => active.has(Number(relId(task.list))))
        .map((task) => {
          const items = (task.checklists ?? []).flatMap((c) => c.items ?? [])
          return {
            assignees: ids(task.assignees),
            attachments: (task.attachments ?? []).length,
            checklist: { done: items.filter((i) => i.done).length, total: items.length },
            completed: Boolean(task.completed),
            createdAt: task.createdAt,
            searchText: [plainText(task.description), ...items.map((i) => i.text)].join(' '),
            dueDate: task.dueDate ?? null,
            id: task.id,
            labels: ids(task.labels),
            list: Number(relId(task.list)),
            priority: asPriority(task.priority),
            title: task.title,
            updatedAt: task.updatedAt,
          }
        })}
    />
  )
}
