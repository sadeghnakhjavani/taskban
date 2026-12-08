import { sql } from '@payloadcms/db-postgres/drizzle'
import { decodeJwt, jwtVerify } from 'jose'
import type { CollectionAfterLoginHook, CollectionBeforeLoginHook, Payload, PayloadRequest } from 'payload'
import { AuthenticationError, JWT_AUTH_VERSION } from 'payload'
import { parseCookies } from 'payload/shared'

import { decryptSecret, matchStep } from './secret'

/**
 * Two-step sign-in for `admins`. After the password, the new Payload session is moved from
 * `sessions` to `totpPending`: Payload's own JWT check then rejects that token on every route
 * (panel, REST, GraphQL), until a code moves it back (`releaseSession`).
 */

/** `ADMIN_TOTP=enroll` (rollout only): an admin without a device links one right after the password. Anything else is strict. */
export const totpMode = (): 'enroll' | 'strict' => (process.env.ADMIN_TOTP?.trim() === 'enroll' ? 'enroll' : 'strict')

export const PENDING_MS = 10 * 60 * 1000
export const ENROLL_WINDOW_MS = 24 * 60 * 60 * 1000
/** A device that was never confirmed is dropped after this. */
export const SETUP_MS = 15 * 60 * 1000

type SessionRow = { createdAt?: Date | string; expiresAt: Date | string; id: string }
type PendingRow = { expiresAt: Date | string; id?: string; sid: string }

/** The raw admin row: sessions and hidden fields included. */
export type AdminRow = {
  email: string
  id: number
  role?: string
  sessions?: SessionRow[] | null
  totpActive?: boolean | null
  totpEnrollUntil?: null | string
  totpPending?: PendingRow[] | null
  totpRecovery?: null | string[]
}

const live = (row: { expiresAt: Date | string }, now = Date.now()) => new Date(row.expiresAt).getTime() > now

export const adminRow = async (payload: Payload, id: number | string, req?: PayloadRequest): Promise<AdminRow | null> =>
  (await payload.db.findOne({ collection: 'admins', req, where: { id: { equals: id } } })) as AdminRow | null

/**
 * Writes raw admin fields (no hooks, no access). Plain columns go alone. Arrays (`sessions`,
 * `totpPending`) go with the whole current row, as Payload's own session code does: the adapter
 * rewrites every array of the row, so a partial write would empty another array. Mixed in one write,
 * the adapter would also upsert the main row without `email` (NOT NULL).
 */
export const saveAdminRow = async (payload: Payload, id: number, data: Partial<AdminRow>, req?: PayloadRequest) => {
  const { sessions, totpPending, ...columns } = data
  if (Object.keys(columns).length)
    await payload.db.updateOne({ collection: 'admins', data: columns as never, id, req, returning: false })
  if (!sessions && !totpPending) return
  const row = (await payload.db.findOne({ collection: 'admins', req, where: { id: { equals: id } } })) as Record<string, unknown> | null
  if (!row) return
  const full = { ...row, ...(sessions ? { sessions } : {}), ...(totpPending ? { totpPending } : {}), updatedAt: null }
  await payload.db.updateOne({ collection: 'admins', data: full as never, id, req, returning: false })
}

/** May link a first device without a code: no active device and enrolment open (rollout, or a window a super-admin opened). */
export const canEnroll = (admin: AdminRow, now = Date.now()) =>
  !admin.totpActive &&
  (totpMode() === 'enroll' || Boolean(admin.totpEnrollUntil && new Date(admin.totpEnrollUntil).getTime() > now))

/** beforeLogin: strict mode turns away an admin who has no device and no open window (same answer as a wrong password). */
export const refuseWithoutDevice: CollectionBeforeLoginHook = ({ user }) => {
  if (!canEnroll(user as AdminRow) && !(user as AdminRow).totpActive) throw new AuthenticationError()
  return user
}

/** afterLogin: the password was right; the session waits for a code. Also after a password reset. */
export const holdSession: CollectionAfterLoginHook = async ({ req, token, user }) => {
  const sid = decodeJwt(token).sid
  if (typeof sid !== 'string') throw new AuthenticationError()
  const admin = await adminRow(req.payload, user.id, req)
  if (!admin) throw new AuthenticationError()
  await saveAdminRow(
    req.payload,
    admin.id,
    {
      sessions: (admin.sessions ?? []).filter((row) => row.id !== sid),
      totpPending: [...(admin.totpPending ?? []).filter((row) => live(row)), { expiresAt: new Date(Date.now() + PENDING_MS).toISOString(), id: sid, sid }],
    },
    req,
  )
  return user
}

/** The admin and session id behind this request's cookie, when that session is waiting for a code. */
export const pendingFromHeaders = async (payload: Payload, headers: Headers): Promise<{ admin: AdminRow; sid: string } | null> => {
  const token = parseCookies(headers).get(`${payload.config.cookiePrefix}-token`)
  if (!token) return null
  try {
    const { payload: claims, protectedHeader } = await jwtVerify(token, new TextEncoder().encode(payload.secret))
    if (protectedHeader.authVersion !== JWT_AUTH_VERSION || claims.collection !== 'admins') return null
    if (typeof claims.sid !== 'string' || (typeof claims.id !== 'number' && typeof claims.id !== 'string')) return null
    const admin = await adminRow(payload, claims.id)
    const sid = claims.sid
    return admin?.totpPending?.some((row) => row.sid === sid && live(row)) ? { admin, sid } : null
  } catch {
    return null
  }
}

/** A code (or a recovery code) was accepted: the waiting session becomes a normal Payload session. */
export const releaseSession = async (payload: Payload, admin: AdminRow, sid: string, tokenExpirationSeconds: number) => {
  const now = Date.now()
  await saveAdminRow(payload, admin.id, {
    sessions: [
      ...(admin.sessions ?? []).filter((row) => live(row, now)),
      { createdAt: new Date(now).toISOString(), expiresAt: new Date(now + tokenExpirationSeconds * 1000).toISOString(), id: sid },
    ],
    totpPending: (admin.totpPending ?? []).filter((row) => row.sid !== sid && live(row, now)),
  })
}

type DeviceRow = { active?: boolean | null; admin: number; id: number; lastStep?: null | number; name: string; secret: string }

export const devicesOf = async (payload: Payload, admin: number, onlyActive = true) =>
  (
    await payload.find({
      collection: 'admin-totp-devices',
      depth: 0,
      limit: 50,
      overrideAccess: true,
      pagination: false,
      showHiddenFields: true,
      where: { and: [{ admin: { equals: admin } }, ...(onlyActive ? [{ active: { equals: true } }] : [])] },
    })
  ).docs as unknown as DeviceRow[]

/**
 * Accepts a code from one of these devices and records its step in one conditional UPDATE, so the
 * same code is never accepted twice, even by two requests at once. Returns the device or null.
 */
export const acceptCode = async (payload: Payload, devices: DeviceRow[], code: unknown, now = Date.now()) => {
  for (const device of devices) {
    const step = matchStep(decryptSecret(device.secret), code, now)
    if (step === null) continue
    const { rows } = (await payload.db.drizzle.execute(sql`
      update admin_totp_devices set last_step = ${step}, last_used_at = now()
      where id = ${device.id} and (last_step is null or last_step < ${step})
      returning id`)) as { rows: unknown[] }
    if (rows.length) return device
  }
  return null
}

/** `admins.totpActive` follows whether the admin has an active device (the list column, strict login). */
export const syncTotpActive = async (payload: Payload, admin: number) => {
  const active = (await devicesOf(payload, admin)).length > 0
  await saveAdminRow(payload, admin, { totpActive: active, ...(active ? { totpEnrollUntil: null } : {}) })
  return active
}
