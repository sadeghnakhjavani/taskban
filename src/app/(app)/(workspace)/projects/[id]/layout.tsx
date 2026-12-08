import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { isOrgAdmin, relId } from '@/access/taskban/roles'

import { loadProject } from './project'
import { ProjectNav } from './ProjectNav'
import { ProjectSwitcher } from './ProjectSwitcher'

/** Every project page: back link, name, then the project tabs and tools. */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ id: string }>
}) {
  const { id: rawId } = await params
  const { project, role, t, user, workspace } = await loadProject(rawId)
  // Mirrors the collection's delete access: org owner/admin, or the project's creator.
  const canDelete = isOrgAdmin(user) || String(relId(project.createdBy)) === String(user.id)

  return (
    <div className="flex flex-col gap-4">
      <header className="tb-rise flex flex-col gap-2">
        <Link
          className="flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-primary"
          href="/projects"
        >
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
          {t('board.back')}
        </Link>
        <ProjectSwitcher
          current={{
            color: project.color ?? null,
            description: project.description ?? null,
            id: project.id,
            name: project.name,
          }}
          projects={workspace.projects}
        />
      </header>

      <ProjectNav
        canCopy={workspace.canCreateProject}
        canDelete={canDelete}
        canEdit={role === 'admin'}
        project={{
          color: project.color ?? null,
          description: project.description ?? null,
          id: project.id,
          name: project.name,
        }}
      />

      {children}
    </div>
  )
}
