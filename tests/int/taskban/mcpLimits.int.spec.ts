import type { Payload } from 'payload'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { McpCaller } from '@/lib/mcp/auth'
import { checkCallLimits } from '@/lib/mcp/limits'
import { clampLimits, planCaps } from '@/lib/mcp/permissions'
import { resetRateLimits } from '@/lib/rateLimit'

const stored = { perDay: 200, perMinute: 15, writesPerDay: 50 }
const caller = (plan: 'free' | 'pro', connection = 1) =>
  ({ connection: { id: connection }, limits: clampLimits(stored, plan), user: { id: 1, plan } }) as unknown as McpCaller
/** A call log that already holds a huge number of calls. */
const busyPayload = () => {
  const count = vi.fn(async () => ({ totalDocs: 1_000_000 }))
  return { count, payload: { count } as unknown as Payload }
}

describe('MCP limits', () => {
  beforeEach(() => resetRateLimits())

  it('pro has no daily quota for any kind of call, whatever the connection stored', async () => {
    const { count, payload } = busyPayload()
    for (const kind of ['read', 'write', 'delete'] as const)
      expect(await checkCallLimits(payload, caller('pro'), kind)).toEqual({ ok: true })
    expect(count).not.toHaveBeenCalled()
  })

  it('pro is still capped per minute, across all connections together', async () => {
    const { payload } = busyPayload()
    const cap = planCaps('pro').perMinute
    for (let i = 0; i < cap; i++) expect((await checkCallLimits(payload, caller('pro', i % 2), 'read')).ok).toBe(true)
    expect((await checkCallLimits(payload, caller('pro', 3), 'read')).ok).toBe(false)
  })

  it('free keeps its daily quota', async () => {
    expect((await checkCallLimits(busyPayload().payload, caller('free'), 'read')).ok).toBe(false)
  })

  it('limits saved on pro fall back to the free ones after a downgrade', () => {
    expect(clampLimits(clampLimits(undefined, 'pro'), 'free')).toEqual({ perDay: 200, perMinute: 20, writesPerDay: 50 })
  })
})
