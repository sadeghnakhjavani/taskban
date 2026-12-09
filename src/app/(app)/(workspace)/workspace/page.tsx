import type { Metadata } from 'next'
import React from 'react'

import { PageHeader } from '@/components/shell/Page'
import { isWorkspaceOwner } from '@/access/taskban/roles'

import { pageContext } from '../session'
import { WorkspaceSettings } from './WorkspaceSettings'

export const metadata: Metadata = { title: 'Workspace' }

/** The active workspace: its name, colour, logo and ownership (owner), or leaving (members). */
export default async function WorkspacePage() {
  const { t, workspace } = await pageContext()
  const { active } = workspace
  return (
    <>
      <PageHeader subtitle={isWorkspaceOwner(active.role) ? t('workspace.subtitle') : undefined}
        title={isWorkspaceOwner(active.role) ? t('workspace.settings') : t('workspace.leave.title')} />
      <WorkspaceSettings
        hasProjects={workspace.counts.projects > 0}
        members={workspace.teammates
          .filter((p) => !p.you && p.role && p.role !== 'owner')
          .map((p) => ({ avatarUrl: p.avatarUrl, id: p.id, mobile: p.mobile, name: p.name }))}
        key={active.id}
        workspace={active}
      />
    </>
  )
}
