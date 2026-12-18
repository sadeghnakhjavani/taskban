import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { isWorkspaceOwner } from '@/access/taskban/roles'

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
  const { project, role, t, workspace, workspaceRole } = await loadProject(rawId)
  // Only the workspace owner moves a project to the trash.
  const canDelete = isWorkspaceOwner(workspaceRole)

  return (
    <div className="relative flex flex-col gap-4 max-sm:-mt-4 max-sm:gap-1 max-sm:[--tabs-h:2.5rem]">
      {/* Phones: this row folds away while a board list is scrolled (`data-tb-compact`); the mark in the
          tab row, or pulling a list down at its top, brings it back. */}
      <header className="tb-project-head tb-rise flex flex-col gap-2">
        <Link
          className="flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-primary max-sm:hidden"
          href="/projects"
        >
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
          {t('board.back')}
        </Link>
        <ProjectSwitcher
          current={{
            avatarUrl: workspace.projects.find((p) => p.id === project.id)?.avatarUrl ?? null,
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
          avatarUrl: workspace.projects.find((p) => p.id === project.id)?.avatarUrl ?? null,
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
