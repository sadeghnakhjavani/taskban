import { FolderKanban, Trash2 } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { isWorkspaceOwner } from '@/access/taskban/roles'
import { CreateProject } from '@/components/shell/CreateDialogs'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { Button } from '@/components/ui/button'

import { getProjectStats } from '@/lib/workspace'

import { pageContext } from '../session'
import { type ProjectRow, ProjectsTable } from './ProjectsTable'

export const metadata: Metadata = { title: 'Projects' }

export default async function ProjectsPage() {
  const { t, user, workspace } = await pageContext()
  const stats = await getProjectStats(
    user,
    workspace.projects.map((p) => p.id),
  )
  const editable = new Set(workspace.adminProjects.map((p) => p.id))
  const rows: ProjectRow[] = workspace.projects.map((project) => {
    const s = stats.get(project.id)
    return {
      ...project,
      canEdit: editable.has(project.id),
      done: s?.done ?? 0,
      lastDoneAt: s?.lastDoneAt ?? null,
      myOpen: s ? s.mine.total - s.mine.done : 0,
      total: s?.total ?? 0,
    }
  })
  const trash = isWorkspaceOwner(workspace.active.role) ? (
    <Button asChild className="h-11 rounded-xl px-3 max-sm:size-9 max-sm:px-0" variant="outline">
      <Link aria-label={t('nav.trash')} href="/trash" title={t('nav.trash')}>
        <Trash2 aria-hidden className="size-4" />
        <span className="hidden sm:inline">{t('nav.trash')}</span>
      </Link>
    </Button>
  ) : null
  const create = <CreateProject allowed={workspace.canCreateProject} />
  const actions = (
    <div className="grid auto-cols-fr grid-flow-col items-start gap-2">
      {create}
      {trash}
    </div>
  )
  return (
    <>
      {/* Phones: no title; the same buttons sit in the list's toolbar row. */}
      <PageHeader
        actions={actions}
        className="max-sm:hidden"
        subtitle={t('projects.subtitle')}
        title={t('nav.projects')}
      />
      {rows.length ? (
        <ProjectsTable
          canDelete={isWorkspaceOwner(workspace.active.role)}
          mobileEnd={<div className="sm:hidden">{trash}</div>}
          mobileNote={
            workspace.canCreateProject ? null : (
              <p className="text-xs text-muted-foreground">{t('plan.limitProject')}</p>
            )
          }
          mobileStart={
            <div className="sm:hidden">
              <CreateProject allowed={workspace.canCreateProject} note={false} />
            </div>
          }
          people={workspace.teammates}
          projects={rows}
        />
      ) : (
        <EmptyState icon={FolderKanban} text={t('projects.empty')} />
      )}
    </>
  )
}
