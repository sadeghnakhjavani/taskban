import type { PayloadRequest } from 'payload'

import { relId } from '@/access/taskban/roles'
import type { McpConnection, User } from '@/payload-types'

import { clampLimits, type McpLimits, type McpPermissions, normalizePermissions, API_KEY_PREFIX } from './permissions'
import { ACCESS_PREFIX, findToken, hashToken } from './tokens'

export type McpCaller = {
  connection: McpConnection
  limits: McpLimits
  permissions: McpPermissions
  /** The owner, as the Local API expects a signed-in user. */
  user: User & { collection: 'users' }
  via: 'api-key' | 'oauth'
}

const bearerOf = (req: PayloadRequest) => {
  const header = req.headers.get('Authorization')
  return header?.startsWith('Bearer ') ? header.slice(7).trim() : null
}

/**
 * Who is calling `/api/mcp`: an OAuth access token (ChatGPT, Claude…) or the connection's API key
 * (Claude Code and other local clients). Null when the token, connection or user is not usable now:
 * turning a connection off, letting it expire or deactivating the user cuts access at once.
 */
export const mcpCaller = async (req: PayloadRequest): Promise<McpCaller | null> => {
  const bearer = bearerOf(req)
  if (!bearer) return null

  let connection: McpConnection | null = null
  let via: McpCaller['via']
  if (bearer.startsWith(ACCESS_PREFIX)) {
    const token = await findToken(req, 'access', bearer)
    if (!token) return null
    connection = (await req.payload
      .findByID({ collection: 'mcp-connections', depth: 0, disableErrors: true, id: token.connection, overrideAccess: true, req })
      .catch(() => null)) as McpConnection | null
    via = 'oauth'
  } else if (bearer.startsWith(API_KEY_PREFIX)) {
    const { docs } = await req.payload.find({
      collection: 'mcp-connections',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
      where: { apiKeyHash: { equals: hashToken(bearer) } },
    })
    connection = (docs[0] as McpConnection | undefined) ?? null
    via = 'api-key'
  } else return null

  if (!connection || connection.enabled === false) return null
  if (connection.expiresAt && new Date(connection.expiresAt).getTime() <= Date.now()) return null

  const owner = (await req.payload
    .findByID({ collection: 'users', depth: 0, disableErrors: true, id: relId(connection.owner)!, overrideAccess: true, req })
    .catch(() => null)) as User | null
  if (!owner || owner.active === false || owner.kind === 'bot') return null

  return {
    connection,
    limits: clampLimits(connection.limits as Partial<McpLimits> | undefined, owner.plan),
    permissions: normalizePermissions(connection.permissions),
    user: { ...owner, collection: 'users' },
    via,
  }
}
