/**
 * What an MCP connection may do. Shared by the server (tools, checks) and the settings UI, so it
 * imports nothing server-only.
 *
 * A connection never gets more than its owner can do in the app: every tool runs as the user with
 * the normal access rules. These switches only narrow it further, and all start off.
 */
export const MCP_RESOURCES = ['projects', 'tasks', 'comments', 'labels', 'members', 'notes', 'meetings', 'reminders'] as const
export type McpResource = (typeof MCP_RESOURCES)[number]

export const MCP_ACTIONS = ['read', 'create', 'update', 'delete'] as const
export type McpAction = (typeof MCP_ACTIONS)[number]

export type McpPermissions = Partial<Record<McpResource, McpAction[]>>

/** Resources that live in a workspace (notes are personal and follow their own sharing). */
export const WORKSPACE_RESOURCES: readonly McpResource[] = ['projects', 'tasks', 'comments', 'labels', 'members', 'meetings', 'reminders']

/** Keeps only known resources and actions; writing implies reading the same resource. */
export const normalizePermissions = (value: unknown): McpPermissions => {
  const out: McpPermissions = {}
  if (!value || typeof value !== 'object') return out
  for (const resource of MCP_RESOURCES) {
    const raw = (value as Record<string, unknown>)[resource]
    if (!Array.isArray(raw)) continue
    const actions = MCP_ACTIONS.filter((a) => raw.includes(a))
    if (actions.length && !actions.includes('read')) actions.unshift('read')
    if (actions.length) out[resource] = actions
  }
  return out
}

export const can = (permissions: McpPermissions, resource: McpResource, action: McpAction) =>
  Boolean(permissions[resource]?.includes(action))

/** A sensible start: read-only on the work, nothing else. */
export const READ_ONLY_PRESET: McpPermissions = { projects: ['read'], tasks: ['read'] }

/** `null` is unlimited. Not `Infinity`: limits travel as JSON. */
export type McpLimits = { perDay: null | number; perMinute: number; writesPerDay: null | number }

export type McpPlanCaps = McpLimits & { connections: number; deletesPerDay: null | number }

/**
 * Upper bounds per plan. A connection's own limits are clamped to these, and so is the user's total.
 * Pro has no usage quota: its per-minute cap is only there to stop floods and runaway agents.
 */
export const MCP_PLAN_CAPS: Record<'free' | 'pro', McpPlanCaps> = {
  free: { connections: 3, deletesPerDay: 10, perDay: 300, perMinute: 20, writesPerDay: 100 },
  pro: { connections: 20, deletesPerDay: null, perDay: null, perMinute: 100, writesPerDay: null },
}

const DEFAULT_LIMITS = { perDay: 200, perMinute: 15, writesPerDay: 50 }

export const planCaps = (plan: null | string | undefined) => MCP_PLAN_CAPS[plan === 'pro' ? 'pro' : 'free']

const clampInt = (value: unknown, fallback: number, max: number) => {
  const n = Math.floor(Number(value))
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : Math.min(fallback, max)
}

/**
 * The limits a connection really gets (`undefined`: a new one's defaults). Without a daily quota
 * (Pro) the stored numbers are ignored, also those saved before an upgrade.
 */
export const clampLimits = (value: Partial<McpLimits> | undefined, plan: null | string | undefined): McpLimits => {
  const caps = planCaps(plan)
  if (caps.perDay === null || caps.writesPerDay === null)
    return { perDay: null, perMinute: caps.perMinute, writesPerDay: null }
  return {
    perDay: clampInt(value?.perDay, DEFAULT_LIMITS.perDay, caps.perDay),
    perMinute: clampInt(value?.perMinute, DEFAULT_LIMITS.perMinute, caps.perMinute),
    writesPerDay: clampInt(value?.writesPerDay, DEFAULT_LIMITS.writesPerDay, caps.writesPerDay),
  }
}

/** Key prefixes: OAuth tokens (see tokens.ts) and the connection's own key for local clients. */
export const API_KEY_PREFIX = 'tbmcp_'
