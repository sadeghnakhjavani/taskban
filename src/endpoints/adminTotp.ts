import { APIError, type Endpoint, type Payload, type PayloadRequest } from 'payload'
import QRCode from 'qrcode'

import { isAdminUser, isSuperAdminUser } from '@/access/roles'
import { encryptSecret, findRecoveryCode, hashRecoveryCode, newDeviceSecret, newRecoveryCodes } from '@/lib/auth/totp/secret'
import {
  acceptCode,
  adminRow,
  type AdminRow,
  canEnroll,
  devicesOf,
  ENROLL_WINDOW_MS,
  pendingFromHeaders,
  releaseSession,
  saveAdminRow,
  SETUP_MS,
  syncTotpActive,
} from '@/lib/auth/totp/session'
import { rateLimit } from '@/lib/rateLimit'
import { clientIpFromHeaders } from '@/lib/http/clientIp'

/**
 * `/api/admins/totp/*`: link authenticator apps, enter the sign-in code, recovery codes (super-admins
 * only), and a super-admin's reset of another admin.
 */

const MAX_DEVICES = 5
/** Per IP and per admin, for every endpoint that checks a code (and the password login, `limitLoginByIp`). */
const CODE_LIMIT = { limit: 10, windowSeconds: 15 * 60 }

const MESSAGES = {
  bad_request: 'درخواست نامعتبر است.',
  forbidden: 'اجازهٔ این کار را ندارید.',
  invalid_code: 'کد نادرست است یا قبلاً استفاده شده.',
  last_device: 'آخرین اپ را نمی‌توان حذف کرد؛ اول اپ دیگری اضافه کنید.',
  not_found: 'پیدا نشد.',
  rate_limited: 'تلاش‌ها بیش از حد مجاز بود. کمی بعد دوباره امتحان کنید.',
  too_many_devices: `حداکثر ${MAX_DEVICES} اپ می‌توانید وصل کنید.`,
  unauthorized: 'نشست شما تمام شده. دوباره وارد شوید.',
} as const

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { headers: { 'Cache-Control': 'no-store', ...headers }, status })

const fail = (code: keyof typeof MESSAGES, status: number, retryAfterSeconds?: number) =>
  json({ error: code, message: MESSAGES[code] }, status, retryAfterSeconds ? { 'Retry-After': String(retryAfterSeconds) } : {})

const readBody = async (req: PayloadRequest): Promise<Record<string, unknown>> => {
  try {
    const body = await req.json?.()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** null when allowed; otherwise the 429 to return. */
export const limitCodeTries = async (headers: Headers, admin: number) => {
  const ip = clientIpFromHeaders(headers)
  for (const key of [`admin:totp:admin:${admin}`, ...(ip ? [`admin:totp:ip:${ip}`] : [])]) {
    const result = await rateLimit(key, CODE_LIMIT)
    if (!result.allowed) return fail('rate_limited', 429, result.retryAfterSeconds)
  }
  return null
}

type AuditAction =
  | 'recoveryRegenerated'
  | 'recoveryUsed'
  | 'totpAdded'
  | 'totpFailed'
  | 'totpRemoved'
  | 'totpReset'
  | 'totpVerified'

/** TaskBan has no audit-log collection yet: security events go to the server log. */
const audit = async (req: PayloadRequest, actor: AdminRow, action: AuditAction, target: number, summary?: string) => {
  const line = `[admin-totp] ${action} actor=${actor.id} target=${target}${summary ? ` (${summary})` : ''}`
  if (action === 'totpFailed') req.payload.logger.warn(line)
  else req.payload.logger.info(line)
}

const tokenExpiration = (payload: Payload) => payload.collections.admins.config.auth.tokenExpiration

/**
 * Who is acting: a signed-in admin, or (`allowPending`) a session still waiting for its code, which
 * may only link a first device when enrolment is open.
 */
const actorOf = async (req: PayloadRequest, allowPending = false) => {
  if (isAdminUser(req.user) && req.user?.collection === 'admins') {
    const admin = await adminRow(req.payload, req.user.id)
    return admin ? { admin, pendingSid: null as null | string } : null
  }
  if (!allowPending) return null
  const pending = await pendingFromHeaders(req.payload, req.headers)
  return pending && canEnroll(pending.admin) ? { admin: pending.admin, pendingSid: pending.sid } : null
}

/** A signed-in admin proves it is still them with a current code from one of their devices. */
const checkOwnCode = async (req: PayloadRequest, admin: AdminRow, code: unknown) => {
  const limited = await limitCodeTries(req.headers, admin.id)
  if (limited) return limited
  if (await acceptCode(req.payload, await devicesOf(req.payload, admin.id), code)) return null
  await audit(req, admin, 'totpFailed', admin.id)
  return fail('invalid_code', 400)
}

export const adminTotpEndpoints: Endpoint[] = [
  // The sign-in code (or a super-admin's recovery code) after the password.
  {
    path: '/totp/verify',
    method: 'post',
    handler: async (req) => {
      const pending = await pendingFromHeaders(req.payload, req.headers)
      if (!pending) return fail('unauthorized', 401)
      const { admin, sid } = pending
      const body = await readBody(req)
      const limited = await limitCodeTries(req.headers, admin.id)
      if (limited) return limited

      if (body.recovery) {
        const hashes = admin.totpRecovery ?? []
        const index = admin.role === 'super-admin' ? findRecoveryCode(hashes, body.code) : -1
        if (index < 0) {
          await audit(req, admin, 'totpFailed', admin.id, 'recovery')
          return fail('invalid_code', 400)
        }
        await saveAdminRow(req.payload, admin.id, { totpRecovery: hashes.filter((_, i) => i !== index) })
        await releaseSession(req.payload, admin, sid, tokenExpiration(req.payload))
        await audit(req, admin, 'recoveryUsed', admin.id, `${hashes.length - 1}`)
        return json({ ok: true, recoveryLeft: hashes.length - 1 })
      }

      const device = await acceptCode(req.payload, await devicesOf(req.payload, admin.id), body.code)
      if (!device) {
        await audit(req, admin, 'totpFailed', admin.id)
        return fail('invalid_code', 400)
      }
      await releaseSession(req.payload, admin, sid, tokenExpiration(req.payload))
      await audit(req, admin, 'totpVerified', admin.id, device.name)
      return json({ ok: true })
    },
  },
  // The signed-in admin's devices; for a super-admin, how many recovery codes are left.
  {
    path: '/totp/devices',
    method: 'get',
    handler: async (req) => {
      const actor = await actorOf(req)
      if (!actor) return fail('unauthorized', 401)
      const devices = await devicesOf(req.payload, actor.admin.id)
      return json({
        devices: devices.map(({ id, name, ...rest }) => ({
          createdAt: (rest as { createdAt?: string }).createdAt,
          id,
          lastUsedAt: (rest as { lastUsedAt?: string }).lastUsedAt,
          name,
        })),
        recoveryLeft: actor.admin.role === 'super-admin' ? (actor.admin.totpRecovery ?? []).length : null,
      })
    },
  },
  // Step 1 of linking an app: a new secret, as a QR code, an otpauth:// link and text.
  {
    path: '/totp/setup',
    method: 'post',
    handler: async (req) => {
      const actor = await actorOf(req, true)
      if (!actor) return fail('unauthorized', 401)
      const { admin } = actor
      const body = await readBody(req)
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : ''
      if (!name) return fail('bad_request', 400)
      // A signed-in admin who already has a device proves it with a current code.
      if (!actor.pendingSid && admin.totpActive) {
        const failure = await checkOwnCode(req, admin, body.code)
        if (failure) return failure
      }
      const devices = await devicesOf(req.payload, admin.id, false)
      if (devices.filter((device) => device.active).length >= MAX_DEVICES) return fail('too_many_devices', 409)
      // One setup at a time: unconfirmed devices are dropped.
      await req.payload.delete({
        collection: 'admin-totp-devices',
        overrideAccess: true,
        where: { and: [{ admin: { equals: admin.id } }, { active: { not_equals: true } }] },
      })
      const { base32, uri } = newDeviceSecret(admin.email)
      const device = await req.payload.create({
        collection: 'admin-totp-devices',
        data: { active: false, admin: admin.id, name, secret: encryptSecret(base32) },
        depth: 0,
        overrideAccess: true,
      })
      return json({ id: device.id, qr: await QRCode.toString(uri, { margin: 1, type: 'svg' }), secret: base32, uri })
    },
  },
  // Step 2: a code from the new app turns it on. A super-admin's first app also gets recovery codes.
  {
    path: '/totp/confirm',
    method: 'post',
    handler: async (req) => {
      const actor = await actorOf(req, true)
      if (!actor) return fail('unauthorized', 401)
      const { admin, pendingSid } = actor
      const body = await readBody(req)
      const limited = await limitCodeTries(req.headers, admin.id)
      if (limited) return limited
      const device = (await devicesOf(req.payload, admin.id, false)).find((row) => row.id === Number(body.id) && !row.active)
      const createdAt = new Date((device as { createdAt?: string } | undefined)?.createdAt ?? 0).getTime()
      if (!device || Date.now() - createdAt > SETUP_MS) return fail('not_found', 404)
      if (!(await acceptCode(req.payload, [device], body.code))) {
        await audit(req, admin, 'totpFailed', admin.id, device.name)
        return fail('invalid_code', 400)
      }
      await req.payload.update({ collection: 'admin-totp-devices', data: { active: true }, id: device.id, overrideAccess: true })
      await syncTotpActive(req.payload, admin.id)
      await audit(req, admin, 'totpAdded', admin.id, device.name)

      let recoveryCodes: string[] | undefined
      if (admin.role === 'super-admin' && !(admin.totpRecovery ?? []).length) {
        recoveryCodes = newRecoveryCodes()
        await saveAdminRow(req.payload, admin.id, { totpRecovery: recoveryCodes.map(hashRecoveryCode) })
        await audit(req, admin, 'recoveryRegenerated', admin.id)
      }
      // Linked right after the password: this was the second step, so the session is signed in.
      if (pendingSid) {
        const fresh = await adminRow(req.payload, admin.id)
        if (fresh) await releaseSession(req.payload, fresh, pendingSid, tokenExpiration(req.payload))
      }
      return json({ ok: true, recoveryCodes })
    },
  },
  // Remove one of your apps (never the last one), with a current code.
  {
    path: '/totp/remove',
    method: 'post',
    handler: async (req) => {
      const actor = await actorOf(req)
      if (!actor) return fail('unauthorized', 401)
      const { admin } = actor
      const body = await readBody(req)
      const devices = await devicesOf(req.payload, admin.id)
      const device = devices.find((row) => row.id === Number(body.id))
      if (!device) return fail('not_found', 404)
      if (devices.length <= 1) return fail('last_device', 409)
      const failure = await checkOwnCode(req, admin, body.code)
      if (failure) return failure
      await req.payload.delete({ collection: 'admin-totp-devices', id: device.id, overrideAccess: true })
      await syncTotpActive(req.payload, admin.id)
      await audit(req, admin, 'totpRemoved', admin.id, device.name)
      return json({ ok: true })
    },
  },
  // A super-admin's new recovery codes (the old ones stop working), with a current code.
  {
    path: '/totp/recovery',
    method: 'post',
    handler: async (req) => {
      const actor = await actorOf(req)
      if (!actor || !isSuperAdminUser(req.user)) return fail('forbidden', 403)
      const failure = await checkOwnCode(req, actor.admin, (await readBody(req)).code)
      if (failure) return failure
      const codes = newRecoveryCodes()
      await saveAdminRow(req.payload, actor.admin.id, { totpRecovery: codes.map(hashRecoveryCode) })
      await audit(req, actor.admin, 'recoveryRegenerated', actor.admin.id)
      return json({ recoveryCodes: codes })
    },
  },
  // A super-admin resets another admin: apps removed, signed out, 24 hours to link a new app.
  {
    path: '/totp/reset',
    method: 'post',
    handler: async (req) => {
      const actor = await actorOf(req)
      if (!actor || !isSuperAdminUser(req.user)) return fail('forbidden', 403)
      const body = await readBody(req)
      const target = Number(body.admin)
      // Your own reset: `resetAdminTotp` from a server script.
      if (!Number.isInteger(target) || target === actor.admin.id) return fail('bad_request', 400)
      const failure = await checkOwnCode(req, actor.admin, body.code)
      if (failure) return failure
      const row = await resetAdminTotp(req.payload, target)
      if (!row) return fail('not_found', 404)
      await audit(req, actor.admin, 'totpReset', target, row.email)
      return json({ enrollUntil: row.totpEnrollUntil, ok: true })
    },
  },
]

/** Removes every app and session of one admin and opens a 24-hour window to link a new app. Also used by the server script. */
export const resetAdminTotp = async (payload: Payload, id: number) => {
  const admin = await adminRow(payload, id)
  if (!admin) return null
  await payload.delete({ collection: 'admin-totp-devices', overrideAccess: true, where: { admin: { equals: id } } })
  const totpEnrollUntil = new Date(Date.now() + ENROLL_WINDOW_MS).toISOString()
  await saveAdminRow(payload, id, { sessions: [], totpActive: false, totpEnrollUntil, totpPending: [], totpRecovery: [] })
  return { ...admin, totpEnrollUntil }
}

/** beforeOperation (login): at most 10 password tries per IP in 15 minutes. */
export const limitLoginByIp = async (headers: Headers | undefined) => {
  const ip = headers ? clientIpFromHeaders(headers) : null
  if (!ip) return
  const result = await rateLimit(`admin:login:ip:${ip}`, CODE_LIMIT)
  if (!result.allowed) throw new APIError(MESSAGES.rate_limited, 429, { retryAfterSeconds: result.retryAfterSeconds }, true)
}
