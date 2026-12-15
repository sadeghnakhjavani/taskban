import configPromise from '@payload-config'
import { ShieldCheck } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { Card, PageHeader } from '@/components/shell/Page'
import { mcpResource } from '@/lib/mcp/oauth'
import { clampLimits, type McpLimits, normalizePermissions, planCaps } from '@/lib/mcp/permissions'
import { getMemberships } from '@/lib/workspace'

import { pageContext } from '../../session'
import { CopyField, McpConnections, type ConnectionView } from './McpConnections'

export const metadata: Metadata = { title: 'MCP' }

/** The person's MCP connections: what AI apps may do with their data, and what they did. */
export default async function McpPage() {
  const { locale, t, user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const [connections, calls, memberships] = await Promise.all([
    payload.find({
      collection: 'mcp-connections',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      sort: '-createdAt',
      user,
      where: { owner: { equals: user.id } },
    }),
    payload.find({
      collection: 'mcp-calls',
      depth: 0,
      limit: 50,
      overrideAccess: false,
      sort: '-createdAt',
      user,
      where: { user: { equals: user.id } },
    }),
    getMemberships(user),
  ])

  const caps = planCaps(user.plan)
  const when = (value: string) =>
    new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Tehran',
    }).format(new Date(value))
  const names = new Map(connections.docs.map((c) => [c.id, c.name]))

  const views: ConnectionView[] = connections.docs.map((c) => ({
    expired: Boolean(c.expiresAt && new Date(c.expiresAt) <= new Date()),
    expiresAt: c.expiresAt ? when(c.expiresAt) : null,
    id: c.id,
    input: {
      allWorkspaces: Boolean(c.allWorkspaces),
      enabled: c.enabled !== false,
      limits: clampLimits(c.limits as Partial<McpLimits> | undefined, user.plan),
      name: c.name,
      permissions: normalizePermissions(c.permissions),
      workspaces: (c.workspaces ?? []).map((w) => relId(w) as number),
    },
    keyHint: c.apiKeyHint ?? null,
    lastUsed: c.lastUsedAt ? when(c.lastUsedAt) : null,
  }))

  const url = mcpResource()
  return (
    <>
      <PageHeader back={{ href: '/me#apps', label: t('me.title') }} subtitle={t('mcp.subtitle')} title={t('mcp.title')} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
        <Card className="flex flex-col gap-4 p-5 sm:p-6">
          <CopyField label={t('mcp.serverUrl')} value={url} />
          <div className="flex flex-col gap-2 text-sm leading-6">
            <h2 className="font-bold">{t('mcp.howto.title')}</h2>
            <p className="text-muted-foreground">{t('mcp.howto.web')}</p>
            <p className="text-muted-foreground">{t('mcp.howto.local')}</p>
            <pre className="overflow-x-auto rounded-xl bg-muted p-3 text-xs leading-5" dir="ltr">
              {`claude mcp add --transport http taskban ${url} \\\n  --header "Authorization: Bearer tbmcp_…"`}
            </pre>
          </div>
          <div className="flex gap-3 rounded-2xl bg-emerald-500/10 p-4 text-sm leading-6">
            <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="font-bold">{t('mcp.safety.title')}</p>
              <ul className="list-disc ps-4 text-muted-foreground">
                <li>{t('mcp.safety.1')}</li>
                <li>{t(caps.perDay === null ? 'mcp.safety.2.unlimited' : 'mcp.safety.2')}</li>
                <li>{t('mcp.safety.3')}</li>
              </ul>
            </div>
          </div>
        </Card>

        <McpConnections
          activeWorkspace={workspace.active.id}
          caps={{
            deletesPerDay: caps.deletesPerDay,
            perDay: caps.perDay,
            perMinute: caps.perMinute,
            writesPerDay: caps.writesPerDay,
          }}
          connections={views}
          defaults={clampLimits(undefined, user.plan)}
          maxConnections={caps.connections}
          workspaces={memberships.map((w) => ({ id: w.id, name: w.name }))}
        />

        <section aria-labelledby="mcp-activity" className="flex flex-col gap-2">
          <div className="px-1">
            <h2 className="font-bold" id="mcp-activity">
              {t('mcp.activity')}
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">{t('mcp.activity.hint')}</p>
          </div>
          <Card className="divide-y overflow-hidden">
            {calls.docs.length === 0 && <p className="p-5 text-sm text-muted-foreground sm:px-6">{t('mcp.activity.empty')}</p>}
            {calls.docs.map((call) => (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm sm:px-6" key={call.id}>
                <code className="font-medium" dir="ltr">
                  {call.tool}
                </code>
                {call.target && (
                  <span className="text-xs text-muted-foreground" dir="ltr">
                    {call.target}
                  </span>
                )}
                {!call.ok && (
                  <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive" title={call.error ?? ''}>
                    {t('mcp.activity.failed')}
                  </span>
                )}
                <span className="ms-auto text-xs text-muted-foreground">
                  {names.get(relId(call.connection) as number) ?? '—'} · {when(call.createdAt)}
                </span>
              </div>
            ))}
          </Card>
        </section>
      </div>
    </>
  )
}
