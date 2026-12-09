import { FolderKanban } from 'lucide-react'
import type { Metadata } from 'next'
import React from 'react'

import { CreateProject } from '@/components/shell/CreateDialogs'
import { EmptyState, PageHeader } from '@/components/shell/Page'

import { getProjectStats } from '@/lib/workspace'

import { ProjectCard } from '../ProjectCard'
import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Projects' }

export default async function ProjectsPage() {
  const { t, user, workspace } = await pageContext()
  const stats = await getProjectStats(user, workspace.projects.map((p) => p.id))
  return (
    <>
      <PageHeader
        actions={<CreateProject allowed={workspace.canCreateProject} />}
        subtitle={t('projects.subtitle')}
        title={t('nav.projects')}
      />
      {workspace.projects.length ? (
        <div className="tb-rise grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {workspace.projects.map((project) => (
            <ProjectCard key={project.id} people={workspace.teammates} project={project} stats={stats.get(project.id)} />
          ))}
        </div>
      ) : (
        <EmptyState icon={FolderKanban} text={t('projects.empty')} />
      )}
    </>
  )
}
