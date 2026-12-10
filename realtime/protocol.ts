/**
 * Wire protocol shared by the realtime server and its clients.
 *
 * Every frame is a JSON envelope `{ type, data, to? }`. Frames the server relays carry
 * `from` (the sender's member id). The client never chooses its room: it is fixed by the
 * ticket the socket connected with.
 */

export type Role = 'edit' | 'view'

/** Claims of the short-lived HS256 ticket the Next.js app issues (`realtimeTicket`). */
export type TicketClaims = {
  /** User id, or `anon:<random>` for public-link viewers. */
  sub: string
  name: string
  avatar: string | null
  /** `<kind>:<id>`, e.g. `wb:42`. The kind picks the room module. */
  room: string
  role: Role
}

/** What a client sends. */
export type ClientEnvelope = {
  type: string
  data?: unknown
  /** Optional target member id: deliver to that one member instead of the whole room. */
  to?: string
}

/** What the server sends. */
export type ServerEnvelope = {
  type: string
  data?: unknown
  /** Sender member id on relayed frames; absent on frames from the server itself. */
  from?: string
}

/** A connected socket as other members see it. One user with two tabs is two members. */
export type MemberInfo = {
  /** Per-connection id; use it as `to`. */
  id: string
  /** Ticket `sub`. */
  userId: string
  name: string
  avatar: string | null
  role: Role
  /** Stable per user (derived from `userId`), so a user keeps their colour across tabs. */
  color: string
}

/** Core frame types every room kind understands. */
export const CORE = {
  /** server → client, once after connecting: `{ self: MemberInfo, members: MemberInfo[] }` */
  welcome: 'welcome',
  /** server → room on every join/leave: `{ members: MemberInfo[] }` */
  presence: 'presence',
  /** client → server; answered with `pong` carrying the same data */
  ping: 'ping',
  pong: 'pong',
  /** server → client: `{ code, message, ref? }` (`ref` = the offending frame type) */
  error: 'error',
} as const

/** WebSocket close codes the server uses (4000–4999 are application codes). */
export const CLOSE = {
  /** Missing, invalid or expired ticket. */
  unauthorized: 4401,
  /** The ticket's room has an unknown kind or a malformed id. */
  badRoom: 4404,
  /** Kept flooding after being rate limited. */
  rateLimited: 4429,
  /** Server is shutting down; reconnect with a fresh ticket. */
  goingAway: 1001,
} as const

export type ErrorCode =
  | 'bad_json'
  | 'bad_envelope'
  | 'unknown_type'
  | 'forbidden'
  | 'rate_limited'
  | 'unknown_member'
