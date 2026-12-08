import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'

import { AppShell, type ShellUser } from '@/components/shell/AppShell'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getWorkspace } from '@/lib/workspace'

/** Everything except /login lives here: no session, no page. */
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const workspace = await getWorkspace(user)

  const shellUser: ShellUser = {
    avatarUrl: typeof user.avatar === 'object' && user.avatar ? (user.avatar.url ?? null) : null,
    id: user.id,
    mobile: user.mobile,
    name: user.name ?? null,
    orgRole: user.orgRole,
  }
  return (
    <AppShell user={shellUser} workspace={workspace}>
      {children}
    </AppShell>
  )
}
