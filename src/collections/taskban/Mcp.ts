import { APIError, type Access, type CollectionConfig } from 'payload'

import { isPanelUser, isUser, relId, userId } from '@/access/taskban/roles'
import { clampLimits, normalizePermissions, planCaps } from '@/lib/mcp/permissions'

const closed = {
  create: () => false,
  delete: () => false,
  read: () => false,
  update: () => false,
}

/** Panel admins see everything; a user only their own rows (`field` = the owner relationship). */
const ownRows =
  (field: string): Access =>
  ({ req }) => {
    if (isPanelUser(req.user)) return true
    const uid = userId(req.user)
    return uid === null ? false : { [field]: { equals: uid } }
  }

/**
 * A person's MCP connection: what an AI app (ChatGPT, Claude…) or a local client may do on their
 * behalf. Every permission starts off; the connection never exceeds what the user can do in the app.
 * Apps reach it through OAuth (tokens in `mcp-oauth-tokens`) or, for local clients, its API key.
 */
export const McpConnections: CollectionConfig = {
  slug: 'mcp-connections',
  admin: { group: 'MCP', useAsTitle: 'name', defaultColumns: ['name', 'owner', 'enabled', 'lastUsedAt'] },
  access: {
    create: ({ req }) => isPanelUser(req.user) || isUser(req.user),
    delete: ownRows('owner'),
    read: ownRows('owner'),
    update: ownRows('owner'),
  },
  hooks: {
    beforeChange: [
      async ({ data, operation, originalDoc, req }) => {
        if (operation === 'create') {
          const uid = userId(req.user)
          if (uid !== null) data.owner = uid
          if (relId(data.owner) === null) throw new APIError('A connection belongs to a user.', 400)
          const owner = await req.payload.findByID({
            collection: 'users',
            depth: 0,
            id: relId(data.owner)!,
            overrideAccess: true,
            req,
            select: { plan: true },
          })
          const { totalDocs } = await req.payload.count({
            collection: 'mcp-connections',
            overrideAccess: true,
            req,
            where: { owner: { equals: relId(data.owner) } },
          })
          if (totalDocs >= planCaps(owner?.plan).connections)
            throw new APIError('Connection limit reached for your plan.', 403)
        } else if (originalDoc) {
          data.owner = originalDoc.owner
        }
        const ownerId = relId(data.owner ?? originalDoc?.owner)
        const owner = ownerId
          ? await req.payload.findByID({ collection: 'users', depth: 0, id: ownerId, overrideAccess: true, req, select: { plan: true } })
          : null
        if (data.permissions !== undefined) data.permissions = normalizePermissions(data.permissions)
        if (data.limits !== undefined || operation === 'create')
          data.limits = clampLimits(data.limits ?? originalDoc?.limits, owner?.plan)
        if (typeof data.name === 'string') data.name = data.name.trim().slice(0, 60)
        return data
      },
    ],
    // Removing a connection ends every app session on it, and its log. Before the delete: their
    // `connection` is required, so the database cannot null it.
    beforeDelete: [
      async ({ id, req }) => {
        for (const collection of ['mcp-oauth-tokens', 'mcp-calls'] as const)
          await req.payload.delete({ collection, overrideAccess: true, req, where: { connection: { equals: id } } })
      },
    ],
  },
  fields: [
    { name: 'owner', type: 'relationship', relationTo: 'users', index: true, required: true, admin: { readOnly: true } },
    { name: 'name', type: 'text', maxLength: 60, required: true },
    { name: 'enabled', type: 'checkbox', defaultValue: true },
    /** `{ tasks: ['read', 'create'], … }`; see `src/lib/mcp/permissions.ts`. */
    { name: 'permissions', type: 'json', defaultValue: {} },
    /** On: every workspace the owner belongs to, now or later. Off: only `workspaces`. */
    { name: 'allWorkspaces', type: 'checkbox', defaultValue: false },
    { name: 'workspaces', type: 'relationship', relationTo: 'workspaces', hasMany: true },
    /** `{ perMinute, perDay, writesPerDay }`, clamped to the owner's plan (`null`: unlimited). */
    { name: 'limits', type: 'json' },
    { name: 'expiresAt', type: 'date' },
    // Only a SHA-256 of the key; the key itself is shown once.
    {
      name: 'apiKeyHash',
      type: 'text',
      index: true,
      unique: true,
      access: { read: () => false, update: () => false, create: () => false },
      admin: { hidden: true },
    },
    { name: 'apiKeyHint', type: 'text', admin: { readOnly: true } },
    { name: 'lastUsedAt', type: 'date', admin: { readOnly: true } },
  ],
}

/** OAuth clients (ChatGPT, Claude…) registered through `/api/oauth/register`. Local API only. */
export const McpOAuthClients: CollectionConfig = {
  slug: 'mcp-oauth-clients',
  access: closed,
  admin: { group: 'MCP', hidden: true },
  fields: [
    { name: 'clientId', type: 'text', index: true, required: true, unique: true },
    { name: 'name', type: 'text' },
    { name: 'redirectUris', type: 'json', required: true },
  ],
}

/**
 * Authorization codes, access and refresh tokens. Only a SHA-256 of each token is stored. One
 * approval shares `grantId`, so a replayed code or refresh token revokes all of it.
 */
export const McpOAuthTokens: CollectionConfig = {
  slug: 'mcp-oauth-tokens',
  access: closed,
  admin: { group: 'MCP', hidden: true },
  fields: [
    { name: 'kind', type: 'select', options: ['code', 'access', 'refresh'], required: true },
    { name: 'tokenHash', type: 'text', admin: { hidden: true }, index: true, required: true, unique: true },
    { name: 'grantId', type: 'text', index: true, required: true },
    { name: 'client', type: 'relationship', relationTo: 'mcp-oauth-clients', required: true },
    // The connection decides the tools; deleting it ends every token on it.
    { name: 'connection', type: 'relationship', relationTo: 'mcp-connections', index: true, required: true },
    { name: 'redirectUri', type: 'text' },
    { name: 'codeChallenge', type: 'text' },
    { name: 'expiresAt', type: 'date', index: true, required: true },
    { name: 'consumedAt', type: 'date' },
  ],
}

/**
 * One row per tool call that ran: the owner's activity log on `/me/mcp`, and the counter for the
 * free plan's daily limits (so they survive a restart). Kept 30 days.
 */
export const McpCalls: CollectionConfig = {
  slug: 'mcp-calls',
  access: { ...closed, read: ownRows('user') },
  admin: { group: 'MCP', defaultColumns: ['tool', 'user', 'ok', 'createdAt'] },
  fields: [
    { name: 'connection', type: 'relationship', relationTo: 'mcp-connections', index: true, required: true },
    { name: 'user', type: 'relationship', relationTo: 'users', index: true, required: true },
    { name: 'tool', type: 'text', required: true },
    { name: 'kind', type: 'select', options: ['read', 'write', 'delete'], index: true, required: true },
    { name: 'target', type: 'text' },
    { name: 'ok', type: 'checkbox', defaultValue: true },
    { name: 'error', type: 'text' },
    { name: 'durationMs', type: 'number' },
  ],
  timestamps: true,
}
