import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import React from 'react'

import { BrandMark } from '@/components/shell/BrandMark'
import { Card } from '@/components/shell/Page'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { authorizeParams, checkAuthorize, mcpEnabled } from '@/lib/mcp/oauth'
import { DEFAULT_LIMITS, planCaps } from '@/lib/mcp/permissions'
import { getMemberships, getWorkspace } from '@/lib/workspace'

import { ConsentForm } from './ConsentForm'

export const metadata: Metadata = { title: 'MCP' }

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <main className="grid min-h-dvh place-items-center px-4 py-10">
    <Card className="flex w-full max-w-xl flex-col gap-5 p-5 sm:p-7">
      <BrandMark />
      {children}
    </Card>
  </main>
)

/**
 * OAuth consent for MCP apps (the `authorization_endpoint`). The person signs in with their
 * mobile if needed, then picks one of their connections, or makes one here, whose switches the app
 * gets. Approving sends the app an authorization code (see `decideMcpAuthorization`).
 */
export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { t } = await getI18n()
  const message = (title: string, body: string) => (
    <Shell>
      <h1 className="text-lg font-bold">{title}</h1>
      <p className="leading-7 text-muted-foreground">{body}</p>
    </Shell>
  )
  if (!mcpEnabled()) return message(t('mcp.title'), t('mcp.consent.disabled'))

  const params = authorizeParams(await searchParams)
  const payload = await getPayload({ config: configPromise })
  const checked = await checkAuthorize(payload, params)
  if (!checked.ok) {
    if (!checked.page) redirect(checked.redirect)
    return message(t('mcp.consent.invalid'), t('mcp.consent.invalid.body'))
  }

  const user = await getCurrentUser()
  const query = params.toString()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${query}`)}`)

  const [connections, memberships, workspace] = await Promise.all([
    payload.find({
      collection: 'mcp-connections',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { expiresAt: true, name: true, enabled: true },
      sort: '-createdAt',
      user,
      where: { owner: { equals: user.id } },
    }),
    getMemberships(user),
    getWorkspace(user),
  ])
  const caps = planCaps(user.plan)
  const now = Date.now()
  const usable = connections.docs.filter(
    (c) => c.enabled !== false && !(c.expiresAt && new Date(c.expiresAt).getTime() <= now),
  )

  return (
    <Shell>
      <div>
        <h1 className="text-lg font-bold">{t('mcp.consent.title', { client: checked.client.name || 'MCP' })}</h1>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{t('mcp.consent.body')}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t('mcp.consent.as', { name: user.name || user.mobile })}</p>
      </div>
      <ConsentForm
        activeWorkspace={workspace.active.id}
        canCreate={connections.docs.length < caps.connections}
        caps={{ deletesPerDay: caps.deletesPerDay, perDay: caps.perDay, perMinute: caps.perMinute, writesPerDay: caps.writesPerDay }}
        clientName={checked.client.name || 'MCP'}
        connections={usable.map((c) => ({ id: c.id, name: c.name }))}
        defaults={{
          perDay: Math.min(DEFAULT_LIMITS.perDay, caps.perDay),
          perMinute: Math.min(DEFAULT_LIMITS.perMinute, caps.perMinute),
          writesPerDay: Math.min(DEFAULT_LIMITS.writesPerDay, caps.writesPerDay),
        }}
        query={query}
        workspaces={memberships.map((w) => ({ id: w.id, name: w.name }))}
      />
    </Shell>
  )
}
