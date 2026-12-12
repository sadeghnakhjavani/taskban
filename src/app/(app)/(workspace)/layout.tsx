import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'

import { AppShell, type ShellUser } from '@/components/shell/AppShell'
import { InvitationsInbox } from '@/components/shell/InvitationsInbox'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { myPendingInvitations } from '@/lib/invitations'
import { getWorkspace } from '@/lib/workspace'

/** Everything except /login lives here: no session, no page. */
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const [workspace, invitations] = await Promise.all([getWorkspace(user), myPendingInvitations(user)])

  const shellUser: ShellUser = {
    // The session user's avatar is only an id; the teammates list (depth-resolved) has its URL.
    avatarUrl:
      workspace.teammates.find((p) => p.you)?.avatarUrl ??
      (typeof user.avatar === 'object' && user.avatar ? (user.avatar.url ?? null) : null),
    id: user.id,
    mobile: user.mobile,
    name: user.name ?? null,
    plan: user.plan === 'pro' ? 'pro' : 'free',
  }
  return (
    <AppShell user={shellUser} workspace={workspace}>
      <InvitationsInbox invitations={invitations} />
      {children}
    </AppShell>
  )
}
