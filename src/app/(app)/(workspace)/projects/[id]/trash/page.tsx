import type { Metadata } from 'next'
import React from 'react'

import { loadTaskRows } from '@/app/(app)/taskRows'
import { ProjectTasks } from '@/components/board/ProjectTasks'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Deleted tasks' }

/**
 * The project's cards in the trash, in the same list as its Tasks tab. Their creator or a project
 * admin restores them or deletes them for good; after 30 days they go by themselves.
 */
export default async function ProjectTrashPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, payload, user } = await loadProject((await params).id)
  return <ProjectTasks scope="project" trash {...await loadTaskRows(payload, user, id, { trash: true })} />
}
