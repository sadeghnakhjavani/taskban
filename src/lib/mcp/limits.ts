import type { Payload } from 'payload'

import { rateLimit } from '@/lib/rateLimit'

import type { McpCaller } from './auth'
import { planCaps } from './permissions'

export type CallKind = 'delete' | 'read' | 'write'

const DAY_MS = 24 * 60 * 60 * 1000

/** Requests of any kind (initialize, tools/list…) per connection: stops floods before any DB work. */
export const requestLimit = (connectionId: number | string) =>
  rateLimit(`mcp:req:${connectionId}`, { limit: 120, windowSeconds: 60 })

/** Unauthenticated attempts per IP (guessing keys or replaying expired tokens). */
export const failedAuthLimit = (ip: string) => rateLimit(`mcp:badauth:${ip}`, { limit: 30, windowSeconds: 10 * 60 })

export type LimitVerdict = { message: string; ok: false; retryAfterSeconds: number } | { ok: true }

/**
 * Whether one more tool call of this kind is allowed, checked against the connection's own limits
 * and the owner's plan caps (which also bound all their connections together):
 * - per minute: in memory (a burst limit, losing it on restart is harmless);
 * - per day, writes per day, deletes per day (free plan only; `null` is unlimited): counted from the `mcp-calls` log, so they hold
 *   across restarts.
 */
export const checkCallLimits = async (payload: Payload, caller: McpCaller, kind: CallKind): Promise<LimitVerdict> => {
  const caps = planCaps(caller.user.plan)
  const connectionId = caller.connection.id
  const userId = caller.user.id

  for (const [key, limit] of [
    [`mcp:min:c:${connectionId}`, caller.limits.perMinute],
    [`mcp:min:u:${userId}`, caps.perMinute],
  ] as const) {
    const result = await rateLimit(key, { limit, windowSeconds: 60 })
    if (!result.allowed)
      return {
        message: `Rate limit: at most ${limit} tool calls per minute. Wait ${result.retryAfterSeconds}s.`,
        ok: false,
        retryAfterSeconds: result.retryAfterSeconds,
      }
  }

  const since = new Date(Date.now() - DAY_MS).toISOString()
  const count = (extra: Record<string, unknown>) =>
    payload
      .count({
        collection: 'mcp-calls',
        overrideAccess: true,
        where: { and: [{ createdAt: { greater_than: since } }, extra] } as never,
      })
      .then((r) => r.totalDocs)

  const checks: [null | number, () => Promise<number>, string][] = [
    [caller.limits.perDay, () => count({ connection: { equals: connectionId } }), 'tool calls per day on this connection'],
    [caps.perDay, () => count({ user: { equals: userId } }), 'tool calls per day for your account'],
  ]
  if (kind !== 'read') {
    checks.push(
      [
        caller.limits.writesPerDay,
        () => count({ and: [{ connection: { equals: connectionId } }, { kind: { in: ['write', 'delete'] } }] }),
        'changes per day on this connection',
      ],
      [caps.writesPerDay, () => count({ and: [{ user: { equals: userId } }, { kind: { in: ['write', 'delete'] } }] }), 'changes per day for your account'],
    )
  }
  if (kind === 'delete') {
    checks.push([
      caps.deletesPerDay,
      () => count({ and: [{ user: { equals: userId } }, { kind: { equals: 'delete' } }] }),
      'deletions per day for your account',
    ])
  }
  for (const [limit, used, what] of checks) {
    if (limit !== null && (await used()) >= limit)
      return { message: `Daily limit reached: at most ${limit} ${what}. Try again later.`, ok: false, retryAfterSeconds: 3600 }
  }
  return { ok: true }
}

/** Records a call that ran (the user's log and the daily counters); prunes rows older than 30 days now and then. */
export const logCall = async (
  payload: Payload,
  caller: McpCaller,
  entry: { durationMs: number; error?: string; kind: CallKind; ok: boolean; target?: string; tool: string },
) => {
  await payload.create({
    collection: 'mcp-calls',
    data: {
      connection: caller.connection.id,
      durationMs: entry.durationMs,
      error: entry.error?.slice(0, 300),
      kind: entry.kind,
      ok: entry.ok,
      target: entry.target,
      tool: entry.tool,
      user: caller.user.id,
    },
    overrideAccess: true,
  })
  if (Math.random() < 0.02) {
    await payload.delete({
      collection: 'mcp-calls',
      overrideAccess: true,
      where: { createdAt: { less_than: new Date(Date.now() - 30 * DAY_MS).toISOString() } },
    })
  }
}
