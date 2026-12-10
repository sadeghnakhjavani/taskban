import { randomBytes } from 'crypto'
import { SignJWT } from 'jose'

/**
 * Tickets for the realtime WebSocket server (`realtime/`): a short-lived JWT the browser passes
 * when it connects. The server trusts only the ticket (it never reads the database), so every
 * access decision — which room, view or edit — is made here, by the app.
 *
 * Shared with the realtime server: the signing key and the claim shape. Keep `realtime/` in sync.
 */
export type RealtimeRole = 'edit' | 'view'

export type TicketClaims = {
  avatar: null | string
  name: string
  role: RealtimeRole
  /** `<kind>:<id>`, e.g. `wb:42`; later `chat:<id>`. */
  room: string
  /** The user id, or `anon:<random>` for a public-link viewer. */
  sub: string
}

export const TICKET_TTL_SECONDS = 60

/** `REALTIME_SECRET`, the same value the realtime server verifies with. */
export const realtimeSecret = (): Uint8Array => {
  const key = process.env.REALTIME_SECRET
  if (!key) throw new Error('REALTIME_SECRET is not set')
  return new TextEncoder().encode(key)
}

export const anonymousId = () => `anon:${randomBytes(8).toString('base64url')}`

export async function signTicket(claims: TicketClaims): Promise<string> {
  const { sub, ...rest } = claims
  return new SignJWT(rest)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(`${TICKET_TTL_SECONDS}s`)
    .setAudience('taskban-realtime')
    .sign(realtimeSecret())
}
