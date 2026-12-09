import { Users } from 'lucide-react'
import type { Metadata } from 'next'
import React from 'react'

import { isWorkspaceOwner } from '@/access/taskban/roles'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { workspaceOpenInvitations } from '@/lib/invitations'

import { pageContext } from '../session'
import { TeamManager } from './TeamManager'

export const metadata: Metadata = { title: 'Team' }

/** The active workspace's people. Its owner invites by mobile, approves invitations, removes people. */
export default async function TeamPage() {
  const { t, user, workspace } = await pageContext()
  const manage = isWorkspaceOwner(workspace.active.role)
  const invitations = manage ? await workspaceOpenInvitations(user, workspace.active.id) : []
  return (
    <>
      <PageHeader subtitle={t('team.subtitle', { name: workspace.active.name })} title={t('nav.team')} />
      {workspace.teammates.length > 1 || manage ? (
        <TeamManager
          invitations={invitations}
          manage={manage}
          people={workspace.teammates}
          projects={workspace.projects}
          workspaceId={workspace.active.id}
        />
      ) : (
        <EmptyState icon={Users} text={t('team.empty')} />
      )}
    </>
  )
}
