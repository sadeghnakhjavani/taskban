import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'

import { CardLinkOverlay } from '@/components/board/CardLinkOverlay'
import { AppShell, type ShellUser } from '@/components/shell/AppShell'
import { InvitationsInbox } from '@/components/shell/InvitationsInbox'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { myPendingInvitations } from '@/lib/invitations'
import { getWorkspace } from '@/lib/workspace'

import { NameForm } from './NameForm'

/** Everything except /login lives here: no session, no page. */
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  // After the first sign-in nothing else opens until the person has said who they are.
  if (!user.name?.trim()) {
    const { t } = await getI18n()
    return (
      <main className="grid min-h-dvh place-items-center bg-background p-4">
        <div className="flex w-full max-w-md flex-col gap-5 rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
          <div>
            <h1 className="text-xl font-semibold">{t('dash.name.title')}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t('dash.name.body')}</p>
          </div>
          <NameForm />
        </div>
      </main>
    )
  }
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
      <CardLinkOverlay />
    </AppShell>
  )
}
