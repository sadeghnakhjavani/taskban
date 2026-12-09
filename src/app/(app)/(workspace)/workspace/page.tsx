import type { Metadata } from 'next'
import React from 'react'

import { PageHeader } from '@/components/shell/Page'
import { isWorkspaceOwner } from '@/access/taskban/roles'

import { pageContext } from '../session'
import { WorkspaceSettings } from './WorkspaceSettings'

export const metadata: Metadata = { title: 'Workspace' }

/** The active workspace: its name, logo and avatar (owner/admins), ownership, leaving. */
export default async function WorkspacePage() {
  const { t, workspace } = await pageContext()
  const { active } = workspace
  return (
    <>
      <PageHeader subtitle={t('workspace.subtitle')} title={t('workspace.settings')} />
      <WorkspaceSettings
        canEdit={isWorkspaceOwner(active.role)}
        hasProjects={workspace.counts.projects > 0}
        members={workspace.teammates
          .filter((p) => !p.you && p.role && p.role !== 'owner')
          .map((p) => ({ id: p.id, mobile: p.mobile, name: p.name }))}
        workspace={active}
      />
    </>
  )
}
