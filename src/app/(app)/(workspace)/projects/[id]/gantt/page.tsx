import type { Metadata } from 'next'
import React from 'react'

import { canWriteInProject } from '@/access/taskban/projectAccess'
import { loadTaskRows } from '@/app/(app)/taskRows'
import { ProjectGantt } from '@/components/board/ProjectGantt'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Gantt' }

/** The project's cards on a timeline, start to due. Read as the viewer, like the board. */
export default async function ProjectGanttPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, payload, role, user } = await loadProject((await params).id)
  return <ProjectGantt canEdit={canWriteInProject(role)} {...await loadTaskRows(payload, user, id)} />
}
