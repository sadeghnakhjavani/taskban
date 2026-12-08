import { MinimalTemplate } from '@payloadcms/next/templates'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import { formatAdminURL } from 'payload/shared'
import React from 'react'

import { canEnroll, pendingFromHeaders } from '@/lib/auth/totp/session'

import { TwoFactorForm } from './Form'

/** A path on this site only (`?redirect=`: a panel page, or the MCP consent page), never another site. */
const safeRedirect = (value: unknown, adminRoute: string) =>
  typeof value === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(value) ? value : adminRoute

/**
 * `{ADMIN}/two-factor`: the second step after the password. Public (custom views are), so it shows
 * something only for a session waiting for its code; anyone else goes to the login page.
 */
export const TwoFactorView = async ({ initPageResult, searchParams }: AdminViewServerProps) => {
  const { payload } = initPageResult.req
  const adminRoute = payload.config.routes.admin
  const pending = await pendingFromHeaders(payload, await headers())
  if (!pending) redirect(formatAdminURL({ adminRoute, path: '/login' }))
  const { admin } = pending
  return (
    <MinimalTemplate>
      <TwoFactorForm
        email={admin.email}
        mode={admin.totpActive ? 'code' : canEnroll(admin) ? 'enroll' : 'blocked'}
        next={safeRedirect(searchParams?.redirect, adminRoute)}
        superAdmin={admin.role === 'super-admin'}
      />
    </MinimalTemplate>
  )
}

/** On the login page: a session that passed the password but not the code continues on `/two-factor`. */
export const ContinueTwoFactor = async ({ payload, searchParams }: { payload: AdminViewServerProps['initPageResult']['req']['payload']; searchParams?: Record<string, unknown> }) => {
  if (!(await pendingFromHeaders(payload, await headers()))) return null
  const adminRoute = payload.config.routes.admin
  const next = typeof searchParams?.redirect === 'string' ? `?redirect=${encodeURIComponent(searchParams.redirect)}` : ''
  redirect(`${formatAdminURL({ adminRoute, path: '/two-factor' })}${next}`)
}
