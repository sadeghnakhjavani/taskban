import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { ProjectMembers } from '@/components/board/ProjectMembers'

import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Project members' }

/** The project's people. Project admins and the workspace owner only. */
export default async function ProjectMembersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, project, role, workspace } = await loadProject((await params).id)
  if (role !== 'admin') notFound()
  const rows = new Map((project.members ?? []).map((m) => [String(relId(m.user)), m.role] as const))
  const people = workspace.teammates.map((p) => {
    const r = rows.get(String(p.id))
    return {
      avatarUrl: p.avatarUrl,
      id: p.id,
      mobile: p.mobile,
      name: p.name,
      online: p.online,
      projectRole: r ? (r === 'admin' ? ('admin' as const) : ('project_member' as const)) : null,
      you: p.you,
    }
  })
  return <ProjectMembers people={people} projectId={id} projectName={project.name} />
}
