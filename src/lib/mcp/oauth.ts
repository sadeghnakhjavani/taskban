import type { Payload } from 'payload'

import { getServerSideURL } from '@/utilities/getURL'

/** Kill switch: `MCP_ENABLED=false` turns off the MCP server and its OAuth endpoints. */
export const mcpEnabled = () => process.env.MCP_ENABLED !== 'false'

/** The app's public origin: every OAuth URL is built from it, never from the raw Host header. */
export const appOrigin = () => getServerSideURL().replace(/\/$/, '')
export const mcpResource = () => `${appOrigin()}/api/mcp`

// Hosts allowed as https redirect targets for registered clients. Loopback http is always allowed
// (RFC 8252: a code sent there only reaches the user's own machine).
const REDIRECT_HOSTS = ['chatgpt.com', 'chat.openai.com', 'claude.ai', 'claude.com', 'gemini.google.com']

export const isAllowedRedirectUri = (value: unknown) => {
  if (typeof value !== 'string') return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.hash || url.username || url.password) return false
  if (url.protocol === 'http:') return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  return url.protocol === 'https:' && REDIRECT_HOSTS.includes(url.hostname)
}

export const findClient = async (payload: Payload, clientId: null | string | undefined) => {
  if (!clientId) return null
  const { docs } = await payload.find({
    collection: 'mcp-oauth-clients',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    where: { clientId: { equals: clientId } },
  })
  return docs[0] ?? null
}

export const AUTHORIZE_PARAMS = [
  'client_id',
  'redirect_uri',
  'response_type',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
] as const

export const withQuery = (base: string, params: Record<string, string | undefined>) => {
  const url = new URL(base)
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, value)
  return url.toString()
}

export type AuthorizeCheck =
  | { challenge: string; client: { id: number; name?: null | string }; ok: true; redirectUri: string; state?: string }
  /** `redirect`: send the error back to the client; `page`: the client is unknown, show it. */
  | { ok: false; page: true }
  | { ok: false; page: false; redirect: string }

/**
 * Checks an authorization request. Errors that cannot be sent back to a verified redirect URI are
 * shown as a page (RFC 6749 4.1.2.1).
 */
export const checkAuthorize = async (payload: Payload, params: URLSearchParams): Promise<AuthorizeCheck> => {
  const client = await findClient(payload, params.get('client_id'))
  const redirectUri = params.get('redirect_uri')
  const uris = (client?.redirectUris as string[] | undefined) ?? []
  if (!client || !redirectUri || !uris.includes(redirectUri)) return { ok: false, page: true }
  const state = params.get('state') ?? undefined
  const fail = (error: string) => ({
    ok: false as const,
    page: false as const,
    redirect: withQuery(redirectUri, { error, iss: appOrigin(), state }),
  })
  if (params.get('response_type') !== 'code') return fail('unsupported_response_type')
  const challenge = params.get('code_challenge')
  if (!challenge || params.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge))
    return fail('invalid_request')
  const resource = params.get('resource')
  if (resource && resource.replace(/\/$/, '') !== mcpResource()) return fail('invalid_target')
  return { challenge, client: { id: client.id, name: client.name }, ok: true, redirectUri, state }
}

/** Only the authorization parameters, so nothing else rides along into the consent form. */
export const authorizeParams = (input: Record<string, string | string[] | undefined>) => {
  const params = new URLSearchParams()
  for (const name of AUTHORIZE_PARAMS) {
    const value = input[name]
    if (typeof value === 'string') params.set(name, value)
  }
  return params
}
