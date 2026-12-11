'use server'

import configPromise from '@payload-config'
import { revalidatePath } from 'next/cache'
import { createLocalReq, getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getI18n } from '@/lib/i18n/server'
import { appOrigin, authorizeParams, checkAuthorize, withQuery } from '@/lib/mcp/oauth'
import { API_KEY_PREFIX, clampLimits, type McpLimits, type McpPermissions, normalizePermissions } from '@/lib/mcp/permissions'
import { issueToken, newApiKey } from '@/lib/mcp/tokens'
import { getMemberships } from '@/lib/workspace'
import type { User } from '@/payload-types'

type Result = { error?: string; ok?: boolean }

export type ConnectionInput = {
  allWorkspaces: boolean
  enabled: boolean
  /** Stops working this many days from now; null: never; undefined: keep the current expiry. */
  expiresInDays?: null | number
  limits: McpLimits
  name: string
  permissions: McpPermissions
  workspaces: number[]
}

const payloadP = () => getPayload({ config: configPromise })

/** The connection, when it belongs to this user. */
const ownConnection = async (user: User, id: number) => {
  const payload = await payloadP()
  const doc = await payload
    .findByID({ collection: 'mcp-connections', depth: 0, disableErrors: true, id, overrideAccess: false, user })
    .catch(() => null)
  return doc && relId(doc.owner) === user.id ? { doc, payload } : null
}

const toData = async (user: User, input: ConnectionInput) => {
  const { t } = await getI18n()
  const name = String(input.name ?? '').trim()
  if (name.length < 1 || name.length > 60) return { error: t('mcp.error.name') }
  const mine = new Set((await getMemberships(user)).map((w) => w.id))
  const workspaces = (input.workspaces ?? []).filter((id) => mine.has(id))
  const days = input.expiresInDays
  if (days !== undefined && days !== null && !(Number.isInteger(days) && days >= 1 && days <= 366))
    return { error: t('mcp.error.expiry') }
  return {
    data: {
      allWorkspaces: Boolean(input.allWorkspaces),
      enabled: input.enabled !== false,
      ...(days === undefined ? {} : { expiresAt: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null }),
      limits: clampLimits(input.limits, user.plan),
      name,
      permissions: normalizePermissions(input.permissions),
      workspaces,
    },
  }
}

const done = (): Result => {
  revalidatePath('/me/mcp')
  return { ok: true }
}

/** Creates (no `id`) or updates one of the user's connections. */
export async function saveMcpConnection(id: null | number, input: ConnectionInput): Promise<Result & { id?: number }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const built = await toData(user, input)
  if ('error' in built) return { error: built.error }
  const payload = await payloadP()
  try {
    if (id === null) {
      const doc = await payload.create({ collection: 'mcp-connections', data: { ...built.data, owner: user.id }, overrideAccess: false, user })
      return { ...done(), id: doc.id }
    }
    if (!(await ownConnection(user, id))) return { error: t('common.error') }
    await payload.update({ collection: 'mcp-connections', data: built.data, id, overrideAccess: false, user })
    return { ...done(), id }
  } catch (error) {
    const status = (error as { status?: number })?.status
    return { error: status === 403 ? t('mcp.error.quota') : t('common.error') }
  }
}

export async function deleteMcpConnection(id: number): Promise<Result> {
  const user = await getCurrentUser()
  if (!user) return { error: 'Unauthorized' }
  const own = await ownConnection(user, id)
  if (!own) return { error: (await getI18n()).t('common.error') }
  await own.payload.delete({ collection: 'mcp-connections', id, overrideAccess: false, user })
  return done()
}

/** A new API key for local clients; replaces the old one. The key is returned only here. */
export async function createMcpApiKey(id: number): Promise<Result & { key?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: 'Unauthorized' }
  const own = await ownConnection(user, id)
  if (!own) return { error: (await getI18n()).t('common.error') }
  const { hash, hint, key } = newApiKey(API_KEY_PREFIX)
  // `apiKeyHash` is closed to user writes: set only here, after the ownership check.
  await own.payload.update({ collection: 'mcp-connections', data: { apiKeyHash: hash, apiKeyHint: hint }, id, overrideAccess: true })
  revalidatePath('/me/mcp')
  return { key, ok: true }
}

export async function revokeMcpApiKey(id: number): Promise<Result> {
  const user = await getCurrentUser()
  if (!user) return { error: 'Unauthorized' }
  const own = await ownConnection(user, id)
  if (!own) return { error: (await getI18n()).t('common.error') }
  await own.payload.update({ collection: 'mcp-connections', data: { apiKeyHash: null, apiKeyHint: null }, id, overrideAccess: true })
  return done()
}

/** Signs out every app that connected to this connection over OAuth. */
export async function disconnectMcpApps(id: number): Promise<Result> {
  const user = await getCurrentUser()
  if (!user) return { error: 'Unauthorized' }
  const own = await ownConnection(user, id)
  if (!own) return { error: (await getI18n()).t('common.error') }
  await own.payload.delete({ collection: 'mcp-oauth-tokens', overrideAccess: true, where: { connection: { equals: id } } })
  return done()
}

/**
 * The consent decision on `/oauth/authorize`. `choice`: an existing connection's id, a new
 * connection to create, or null to deny. Returns where the browser goes next (the app's redirect URI).
 */
export async function decideMcpAuthorization(
  query: string,
  choice: { connection: number } | { create: ConnectionInput } | null,
): Promise<{ error?: string; redirect?: string }> {
  const user = await getCurrentUser()
  const { t } = await getI18n()
  if (!user) return { error: 'Unauthorized' }
  const payload = await payloadP()
  const params = authorizeParams(Object.fromEntries(new URLSearchParams(query)))
  const checked = await checkAuthorize(payload, params)
  if (!checked.ok) return checked.page ? { error: t('mcp.consent.invalid') } : { redirect: checked.redirect }
  const back = (query: Record<string, string>) =>
    ({ redirect: withQuery(checked.redirectUri, { ...query, iss: appOrigin(), state: checked.state }) })
  if (!choice) return back({ error: 'access_denied' })

  let connectionId: number
  if ('connection' in choice) {
    const own = await ownConnection(user, choice.connection)
    if (!own) return { error: t('common.error') }
    connectionId = own.doc.id
  } else {
    const saved = await saveMcpConnection(null, choice.create)
    if (!saved.id) return { error: saved.error ?? t('common.error') }
    connectionId = saved.id
  }

  const req = await createLocalReq({}, payload)
  const code = await issueToken(req, 'code', {
    client: checked.client.id,
    codeChallenge: checked.challenge,
    connection: connectionId,
    redirectUri: checked.redirectUri,
  })
  return back({ code })
}
