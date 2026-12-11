import { randomUUID } from 'crypto'
import type { Endpoint, PayloadRequest } from 'payload'

import { clientIpFromHeaders } from '@/lib/http/clientIp'
import { rateLimit } from '@/lib/rateLimit'

import { appOrigin, findClient, isAllowedRedirectUri, mcpEnabled, mcpResource } from './oauth'
import { handleMcp } from './server'
import {
  ACCESS_TTL_SECONDS,
  consumeToken,
  deleteExpiredTokens,
  findToken,
  type Grant,
  issueToken,
  pkceChallenge,
  revokeGrant,
  sameString,
} from './tokens'

/**
 * OAuth 2.1 for MCP clients, ported from Shopedia (`src/plugins/mcp/endpoints.ts`) without tenants.
 * The consent step is a TaskBan page (`/oauth/authorize`): the person signs in with their mobile
 * and picks or creates the connection whose switches the app gets.
 */

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

const json = (body: unknown, status = 200) =>
  Response.json(body, { headers: { ...NO_STORE, 'Access-Control-Allow-Origin': '*' }, status })

const oauthError = (error: string, description: string, status = 400) =>
  json({ error, error_description: description }, status)

/** OAuth bodies are form-encoded (RFC 6749); JSON is accepted too. */
const readParams = async (req: PayloadRequest): Promise<URLSearchParams> => {
  const text = (await req.text?.().catch(() => '')) ?? ''
  if (req.headers.get('content-type')?.includes('application/json')) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>
      return new URLSearchParams(Object.entries(body).filter((e): e is [string, string] => typeof e[1] === 'string'))
    } catch {
      return new URLSearchParams()
    }
  }
  return new URLSearchParams(text)
}

const limited = async (req: PayloadRequest, name: string, limit: number) => {
  const ip = clientIpFromHeaders(req.headers) ?? 'unknown'
  const { allowed } = await rateLimit(`mcp-oauth:${name}:ip:${ip}`, { limit, windowSeconds: 60 * 60 })
  return !allowed
}

const disabled = () => json({ error: 'not_found' }, 404)

export const mcpEndpoints: Endpoint[] = [
  ...(['post', 'get', 'delete'] as const).map(
    (method): Endpoint => ({
      handler: (req) => (mcpEnabled() ? handleMcp(req) : Promise.resolve(disabled())),
      method,
      path: '/mcp',
    }),
  ),
  {
    // RFC 9728; served at /.well-known/oauth-protected-resource through a rewrite (next.config.ts).
    path: '/oauth/protected-resource',
    method: 'get',
    handler: async () => {
      if (!mcpEnabled()) return disabled()
      return json({
        authorization_servers: [appOrigin()],
        bearer_methods_supported: ['header'],
        resource: mcpResource(),
        resource_name: 'TaskBan',
        scopes_supported: ['mcp'],
      })
    },
  },
  {
    // RFC 8414; served at /.well-known/oauth-authorization-server through a rewrite.
    path: '/oauth/metadata',
    method: 'get',
    handler: async () => {
      if (!mcpEnabled()) return disabled()
      const origin = appOrigin()
      return json({
        authorization_endpoint: `${origin}/oauth/authorize`,
        code_challenge_methods_supported: ['S256'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        issuer: origin,
        registration_endpoint: `${origin}/api/oauth/register`,
        response_types_supported: ['code'],
        scopes_supported: ['mcp'],
        token_endpoint: `${origin}/api/oauth/token`,
        token_endpoint_auth_methods_supported: ['none'],
      })
    },
  },
  {
    // RFC 7591 dynamic client registration. Open by design: a client gets nothing until a signed-in
    // person approves it, and codes only go to allowlisted redirect URIs.
    path: '/oauth/register',
    method: 'post',
    handler: async (req) => {
      if (!mcpEnabled()) return disabled()
      if (await limited(req, 'register', 30)) return oauthError('slow_down', 'Too many registrations.', 429)
      let body: Record<string, unknown>
      try {
        body = ((await req.json?.()) ?? {}) as Record<string, unknown>
      } catch {
        return oauthError('invalid_client_metadata', 'Body must be JSON.')
      }
      const uris = body.redirect_uris
      if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every(isAllowedRedirectUri)) {
        return oauthError('invalid_redirect_uri', 'Redirect URIs must be https on an allowed host, or loopback.')
      }
      const method = body.token_endpoint_auth_method
      if (method !== undefined && method !== 'none') {
        return oauthError('invalid_client_metadata', 'Only public clients (token_endpoint_auth_method "none") are supported.')
      }
      const name = typeof body.client_name === 'string' ? body.client_name.slice(0, 100) : 'MCP client'
      const clientId = randomUUID()
      await req.payload.create({
        collection: 'mcp-oauth-clients',
        data: { clientId, name, redirectUris: uris },
        overrideAccess: true,
        req,
      })
      return json(
        {
          client_id: clientId,
          client_id_issued_at: Math.floor(Date.now() / 1000),
          client_name: name,
          grant_types: ['authorization_code', 'refresh_token'],
          redirect_uris: uris,
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        },
        201,
      )
    },
  },
  {
    path: '/oauth/token',
    method: 'post',
    handler: async (req) => {
      if (!mcpEnabled()) return disabled()
      if (await limited(req, 'token', 300)) return oauthError('slow_down', 'Too many requests.', 429)
      const params = await readParams(req)
      const client = await findClient(req.payload, params.get('client_id'))
      if (!client) return oauthError('invalid_client', 'Unknown client.', 401)

      const grantType = params.get('grant_type')
      const kind = grantType === 'authorization_code' ? 'code' : grantType === 'refresh_token' ? 'refresh' : null
      if (!kind) return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.')

      const presented = params.get(kind === 'code' ? 'code' : 'refresh_token') ?? ''
      const stored = await findToken(req, kind, presented)
      const invalid = () => oauthError('invalid_grant', 'The code or refresh token is invalid or expired.')
      if (!stored || stored.client !== client.id) return invalid()
      if (stored.consumed) {
        await revokeGrant(req, stored.grantId)
        return invalid()
      }
      if (kind === 'code') {
        const verifier = params.get('code_verifier') ?? ''
        if (
          params.get('redirect_uri') !== stored.redirectUri ||
          !/^[\w.~-]{43,128}$/.test(verifier) ||
          !sameString(pkceChallenge(verifier), stored.codeChallenge ?? '')
        ) {
          return invalid()
        }
      }
      if (!(await consumeToken(req, stored.id))) {
        await revokeGrant(req, stored.grantId)
        return invalid()
      }

      const grant: Grant = { client: client.id, connection: stored.connection, grantId: stored.grantId }
      const accessToken = await issueToken(req, 'access', grant)
      const refreshToken = await issueToken(req, 'refresh', grant)
      await deleteExpiredTokens(req)
      return json({
        access_token: accessToken,
        expires_in: ACCESS_TTL_SECONDS,
        refresh_token: refreshToken,
        scope: 'mcp',
        token_type: 'Bearer',
      })
    },
  },
]
