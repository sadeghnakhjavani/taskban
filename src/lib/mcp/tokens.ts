import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'crypto'
import type { PayloadRequest } from 'payload'

import { relId } from '@/access/taskban/roles'

/** OAuth tokens for MCP, ported from Shopedia (`src/plugins/mcp/tokens.ts`) without tenants. */
export const ACCESS_PREFIX = 'mcpat_'
const REFRESH_PREFIX = 'mcprt_'
const CODE_PREFIX = 'mcpac_'

export const ACCESS_TTL_SECONDS = 60 * 60
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60
const CODE_TTL_SECONDS = 10 * 60

type Kind = 'access' | 'code' | 'refresh'

const PREFIX: Record<Kind, string> = { access: ACCESS_PREFIX, code: CODE_PREFIX, refresh: REFRESH_PREFIX }
const TTL: Record<Kind, number> = {
  access: ACCESS_TTL_SECONDS,
  code: CODE_TTL_SECONDS,
  refresh: REFRESH_TTL_SECONDS,
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export const sameString = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** RFC 7636 S256: base64url(sha256(verifier)). */
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')

export type Grant = {
  client: number | string
  codeChallenge?: string
  connection: number | string
  grantId?: string
  redirectUri?: string
}

export const issueToken = async (req: PayloadRequest, kind: Kind, grant: Grant) => {
  const token = PREFIX[kind] + randomBytes(32).toString('base64url')
  await req.payload.create({
    collection: 'mcp-oauth-tokens',
    data: {
      client: Number(grant.client),
      codeChallenge: grant.codeChallenge,
      connection: Number(grant.connection),
      expiresAt: new Date(Date.now() + TTL[kind] * 1000).toISOString(),
      grantId: grant.grantId ?? randomUUID(),
      kind,
      redirectUri: grant.redirectUri,
      tokenHash: hashToken(token),
    },
    overrideAccess: true,
    req,
  })
  return token
}

export type StoredToken = {
  client: number
  codeChallenge?: null | string
  connection: number
  consumed: boolean
  grantId: string
  id: number
  redirectUri?: null | string
}

/** The token row when it exists, is of this kind and has not expired (consumed ones included). */
export const findToken = async (req: PayloadRequest, kind: Kind, token: string): Promise<null | StoredToken> => {
  if (!token.startsWith(PREFIX[kind])) return null
  const { docs } = await req.payload.find({
    collection: 'mcp-oauth-tokens',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { tokenHash: { equals: hashToken(token) } },
        { kind: { equals: kind } },
        { expiresAt: { greater_than: new Date().toISOString() } },
      ],
    },
  })
  const doc = docs[0]
  if (!doc) return null
  return {
    client: relId(doc.client) as number,
    codeChallenge: doc.codeChallenge,
    connection: relId(doc.connection) as number,
    consumed: Boolean(doc.consumedAt),
    grantId: doc.grantId,
    id: doc.id,
    redirectUri: doc.redirectUri,
  }
}

/** Marks a code or refresh token used. False when another request used it first. */
export const consumeToken = async (req: PayloadRequest, id: number) => {
  const { docs } = await req.payload.update({
    collection: 'mcp-oauth-tokens',
    data: { consumedAt: new Date().toISOString() },
    overrideAccess: true,
    req,
    where: { and: [{ id: { equals: id } }, { consumedAt: { exists: false } }] },
  })
  return docs.length === 1
}

/** A replayed code or refresh token means it leaked: end the whole grant (RFC 9700 4.14). */
export const revokeGrant = (req: PayloadRequest, grantId: string) =>
  req.payload.delete({
    collection: 'mcp-oauth-tokens',
    overrideAccess: true,
    req,
    where: { grantId: { equals: grantId } },
  })

/** Expired rows are useless; dropped whenever new tokens are issued. */
export const deleteExpiredTokens = (req: PayloadRequest) =>
  req.payload.delete({
    collection: 'mcp-oauth-tokens',
    overrideAccess: true,
    req,
    where: { expiresAt: { less_than: new Date().toISOString() } },
  })

/** A new key for local clients (Claude Code…): returned once, only its hash is kept. */
export const newApiKey = (prefix: string) => {
  const key = prefix + randomBytes(32).toString('base64url')
  return { hash: hashToken(key), hint: key.slice(-4), key }
}
