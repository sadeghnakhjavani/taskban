import type { Metadata } from 'next'
import React from 'react'

import { loadTaskRows } from '@/app/(app)/taskRows'
import { ProjectTasks } from '@/components/board/ProjectTasks'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Tasks' }

/**
 * Every card on the project's board (open and done, in active columns) as one searchable,
 * filterable list. Read as the viewer, like the board.
 */
export default async function ProjectTasksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, payload, user } = await loadProject((await params).id)
  return <ProjectTasks scope="project" {...await loadTaskRows(payload, user, id)} />
}
