import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { LabelManager } from '@/components/board/LabelManager'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Project labels' }

/** The project's labels, to create, rename, recolor and delete. Project admins only. */
export default async function ProjectLabelsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, payload, role, user } = await loadProject((await params).id)
  if (role !== 'admin') notFound()

  const [labels, tasks] = await Promise.all([
    payload.find({
      collection: 'labels',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { color: true, name: true },
      sort: 'name',
      user,
      where: { project: { equals: id } },
    }),
    payload.find({
      collection: 'tasks',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { labels: true },
      user,
      where: { project: { equals: id } },
    }),
  ])

  // How many cards carry each label, so a delete is a known quantity.
  const uses = new Map<string, number>()
  for (const task of tasks.docs)
    for (const label of task.labels ?? []) {
      const key = String(relId(label))
      uses.set(key, (uses.get(key) ?? 0) + 1)
    }

  return (
    <LabelManager
      labels={labels.docs.map((l) => ({
        color: l.color,
        id: l.id,
        name: l.name,
        uses: uses.get(String(l.id)) ?? 0,
      }))}
      projectId={id}
    />
  )
}
