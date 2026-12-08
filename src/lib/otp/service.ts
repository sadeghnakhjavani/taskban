import { createHmac, randomInt, timingSafeEqual } from 'crypto'
import type { PayloadRequest } from 'payload'

import type { User } from '@/payload-types'
import { type AppTokens, createAppSession, createUserSession } from '@/lib/auth/userSession'
import { maskMobile, normalizeIranMobile } from '@/lib/mobile/normalize'
import { rateLimit, rateLimitAll, rateLimitCount } from '@/lib/rateLimit'

import { verifyPow } from './pow'
import { getOtpMode, getOtpProvider } from './providers'
import { baleProvider } from './providers/bale'
import { OtpDeliveryError, type OtpMessage } from './types'

/**
 * Mobile + one-time code sign-in for `users`, ported from Shopedia (no tenants).
 * Anyone may register: a new number gets a code, and its first correct code creates the account
 * as a `guest` (free plan: no org access until invited to a project). Deactivated and bot
 * accounts get the same answer as everyone else, but no message.
 */

export type OtpErrorCode =
  | 'captcha_required'
  | 'delivery_failed'
  | 'invalid_code'
  | 'invalid_mobile'
  | 'rate_limited'
  | 'too_many_attempts'

export type OtpFailure = {
  error: OtpErrorCode
  ok: false
  retryAfterSeconds?: number
  status: number
}

/** Where the code went: Bale first when the organization turned it on, then the main provider. */
export type OtpChannel = 'bale' | 'sms'

const CODE_LENGTH = 6
const HOUR = 60 * 60

const OTP_LIMITS = {
  perMobileDay: { limit: 10, windowSeconds: 24 * HOUR },
  perMobileHour: { limit: 5, windowSeconds: HOUR },
  requestsPerIpDay: { limit: 50, windowSeconds: 24 * HOUR },
  requestsPerIpHour: { limit: 20, windowSeconds: HOUR },
  verifiesPerIpTenMinutes: { limit: 30, windowSeconds: 10 * 60 },
}

/** Requests an IP may make in an hour before it must solve a proof of work (`./pow.ts`). */
const FREE_REQUESTS_PER_IP_HOUR = 3

/** SMS an hour for the whole installation; past half of it, everyone solves a proof of work. */
const BUDGET: [string, { limit: number; windowSeconds: number }] = [
  'otp:budget:all',
  { limit: Number(process.env.OTP_BUDGET_HOUR) || 300, windowSeconds: HOUR },
]

class SmsBudgetExceeded extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('hourly SMS budget used up')
  }
}

const baleEnabled = async (req: PayloadRequest) => {
  const org = await req.payload.findGlobal({ slug: 'organization', depth: 0, overrideAccess: true, req })
  return Boolean((org as { baleOtp?: boolean }).baleOtp)
}

const deliver = async (req: PayloadRequest, message: OtpMessage): Promise<OtpChannel> => {
  // Mock (always so in development): no Bale message either, the code is only shown on the form.
  const bale = getOtpMode() !== 'mock' && (await baleEnabled(req)) ? baleProvider() : null
  if (bale) {
    try {
      await bale.send(message)
      return 'bale'
    } catch (error) {
      // Usually no Bale account for this number (code 17): SMS is the fallback.
      req.payload.logger.warn(
        `OTP via Bale failed for ${maskMobile(message.mobile)}, sending by SMS: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
  // The hourly SMS budget counts only real SMS: Bale is free.
  const budget = await rateLimit(BUDGET[0], BUDGET[1])
  if (!budget.allowed) throw new SmsBudgetExceeded(budget.retryAfterSeconds)
  await getOtpProvider().send(message)
  return 'sms'
}

/** Same key for one IPv6 /64 (one customer line hands out a whole /64), the full address for IPv4. */
export const ipKey = (ip: string) => {
  if (!ip.includes(':')) return ip
  const [head, tail = ''] = ip.toLowerCase().split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = ip.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

let warnedNoIp = false

/** Under attack: half the hourly SMS budget used. Logged once an hour. */
const underAttack = async (req: PayloadRequest) => {
  const count = await rateLimitCount(BUDGET[0], BUDGET[1])
  const busy = count >= BUDGET[1].limit / 2
  if (busy && (await rateLimit('otp:alert', { limit: 1, windowSeconds: HOUR })).allowed) {
    req.payload.logger.warn(`OTP spike: ${count} SMS this hour; proof of work now required`)
  }
  return busy
}

const fail = (error: OtpErrorCode, status: number, retryAfterSeconds?: number): OtpFailure => ({
  error,
  ok: false,
  status,
  ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
})

/** HMAC so a leaked table cannot be brute-forced offline without PAYLOAD_SECRET. */
export const hashOtp = (secret: string, mobile: string, code: string) =>
  createHmac('sha256', secret).update(`${mobile}:${code}`).digest('hex')

const generateCode = () => String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0')

/** Code lifetime, resend cooldown and wrong-code limit (env-overridable). */
export const otpSettings = () => ({
  maxAttempts: Number(process.env.OTP_MAX_ATTEMPTS) || 5,
  resendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 60,
  ttlSeconds: Number(process.env.OTP_TTL_SECONDS) || 120,
})

const invalidateActive = async (req: PayloadRequest, mobile: string) =>
  req.payload.update({
    collection: 'otp-codes',
    data: { invalidated: true },
    overrideAccess: true,
    req,
    where: { and: [{ mobile: { equals: mobile } }, { invalidated: { equals: false } }] },
  })

/** The user with this mobile (any state), or null. */
const userByMobile = async (req: PayloadRequest, mobile: string): Promise<User | null> => {
  const { docs } = await req.payload.find({
    collection: 'users',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    where: { mobile: { equals: mobile } },
  })
  return docs[0] ?? null
}

/** Deactivated accounts and bots never sign in with a code. */
const blocked = (user: User | null) => Boolean(user && (user.active === false || user.kind === 'bot'))

/**
 * Self-registration: a free-plan `guest` with no name yet (asked for after the first sign-in).
 * Never the org owner, even on an empty installation (`selfRegistration` skips that rule).
 */
const registerUser = async (req: PayloadRequest, mobile: string): Promise<User | null> => {
  try {
    return await req.payload.create({
      collection: 'users',
      context: { selfRegistration: true, skipActivity: true },
      data: { kind: 'human', mobile, orgRole: 'guest' },
      overrideAccess: true,
      req,
    })
  } catch {
    // Two first sign-ins at once: the other one created it.
    return userByMobile(req, mobile)
  }
}

/**
 * Issues a login code: validates and normalises the mobile, rate-limits, invalidates any previous
 * code, stores only an HMAC with expiry, and delivers it. The response never reveals whether an
 * account exists (unknown numbers are rate-limited the same and simply get no message).
 */
export const requestOtp = async (
  req: PayloadRequest,
  { ip: rawIp, mobile: input, pow }: { ip: string | null; mobile: unknown; pow?: unknown },
): Promise<
  OtpFailure | { channel: OtpChannel; expiresInSeconds: number; ok: true; resendInSeconds: number; sent: boolean }
> => {
  const mobile = normalizeIranMobile(input)
  if (!mobile) return fail('invalid_mobile', 400)

  // Without a trusted proxy there is no client IP: in production all such requests share one
  // limit rather than having none (`TRUST_PROXY`).
  let ip = rawIp ? ipKey(rawIp) : null
  if (!ip && process.env.NODE_ENV === 'production') {
    if (!warnedNoIp) req.payload.logger.warn('OTP request without a client IP: is TRUST_PROXY=true set?')
    warnedNoIp = true
    ip = 'none'
  }

  // IP first, so a blocked sender does not use up the victim's quota.
  if (ip) {
    const byIp = await rateLimitAll([
      [`otp:req:ip:${ip}`, OTP_LIMITS.requestsPerIpHour],
      [`otp:req:ipday:${ip}`, OTP_LIMITS.requestsPerIpDay],
    ])
    if (!byIp.allowed) return fail('rate_limited', 429, byIp.retryAfterSeconds)
  }

  const busyIp =
    ip !== null &&
    (await rateLimitCount(`otp:req:ip:${ip}`, OTP_LIMITS.requestsPerIpHour)) > FREE_REQUESTS_PER_IP_HOUR
  if ((busyIp || (await underAttack(req))) && !(await verifyPow(req.payload.secret, pow)))
    return fail('captcha_required', 428)

  const settings = otpSettings()
  const limited = await rateLimitAll([
    [`otp:req:cooldown:${mobile}`, { limit: 1, windowSeconds: settings.resendCooldownSeconds }],
    [`otp:req:hour:${mobile}`, OTP_LIMITS.perMobileHour],
    [`otp:req:day:${mobile}`, OTP_LIMITS.perMobileDay],
  ])
  if (!limited.allowed) return fail('rate_limited', 429, limited.retryAfterSeconds)

  const success = {
    channel: 'sms' as OtpChannel,
    expiresInSeconds: settings.ttlSeconds,
    ok: true as const,
    resendInSeconds: settings.resendCooldownSeconds,
  }

  // Deactivated or bot numbers get the same answer and no message; new numbers do get a code.
  if (blocked(await userByMobile(req, mobile))) return { ...success, sent: false }

  await invalidateActive(req, mobile)

  const code = generateCode()
  const otp = await req.payload.create({
    collection: 'otp-codes',
    data: {
      attempts: 0,
      codeHash: hashOtp(req.payload.secret, mobile, code),
      expiresAt: new Date(Date.now() + settings.ttlSeconds * 1000).toISOString(),
      invalidated: false,
      mobile,
      purpose: 'login',
    },
    overrideAccess: true,
    req,
  })

  let channel: OtpChannel
  try {
    channel = await deliver(req, { code, mobile, ttlSeconds: settings.ttlSeconds })
  } catch (error) {
    await req.payload.update({
      collection: 'otp-codes',
      data: { invalidated: true },
      id: otp.id,
      overrideAccess: true,
      req,
    })
    if (error instanceof SmsBudgetExceeded) {
      req.payload.logger.warn(`OTP SMS budget used up; refusing ${maskMobile(mobile)}`)
      return fail('rate_limited', 429, error.retryAfterSeconds)
    }
    req.payload.logger.error({
      err: error,
      msg: `OTP delivery failed for ${maskMobile(mobile)} (${error instanceof OtpDeliveryError ? error.provider : 'unknown'})`,
    })
    return fail('delivery_failed', 503)
  }

  return { ...success, channel, sent: true }
}

/**
 * Checks a code. Wrong codes count against the challenge; reaching the limit invalidates it. A
 * correct code is consumed atomically (single use) and null is returned.
 */
export const consumeOtp = async (
  req: PayloadRequest,
  { code, ip, mobile }: { code: unknown; ip: string | null; mobile: string },
): Promise<null | OtpFailure> => {
  const submitted = typeof code === 'string' || typeof code === 'number' ? String(code).trim() : ''
  if (!/^\d{6}$/.test(submitted)) return fail('invalid_code', 400)

  if (ip) {
    const limited = await rateLimit(`otp:verify:ip:${ipKey(ip)}`, OTP_LIMITS.verifiesPerIpTenMinutes)
    if (!limited.allowed) return fail('rate_limited', 429, limited.retryAfterSeconds)
  }

  const settings = otpSettings()
  const { docs } = await req.payload.find({
    collection: 'otp-codes',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    sort: '-createdAt',
    where: {
      and: [
        { mobile: { equals: mobile } },
        { invalidated: { equals: false } },
        { consumedAt: { exists: false } },
      ],
    },
  })
  const otp = docs[0]
  if (!otp || new Date(otp.expiresAt).getTime() <= Date.now()) return fail('invalid_code', 400)
  if (otp.attempts >= settings.maxAttempts) return fail('too_many_attempts', 429)

  const expected = Buffer.from(otp.codeHash, 'hex')
  const actual = Buffer.from(hashOtp(req.payload.secret, mobile, submitted), 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    // Atomic so concurrent wrong guesses each count.
    const updated = await req.payload.db.updateOne({
      collection: 'otp-codes',
      data: { attempts: { $inc: 1 } },
      options: { atomic: true },
      req,
      where: { id: { equals: otp.id } },
    })
    const attempts = (updated as { attempts?: number } | null)?.attempts ?? otp.attempts + 1
    if (attempts >= settings.maxAttempts) {
      await req.payload.db.updateOne({
        collection: 'otp-codes',
        data: { invalidated: true },
        req,
        where: { id: { equals: otp.id } },
      })
      req.payload.logger.warn(`OTP locked for ${maskMobile(mobile)}${ip ? ` (${ip})` : ''}`)
      return fail('too_many_attempts', 429)
    }
    return fail('invalid_code', 400)
  }

  // Single use: only one of several concurrent correct submissions wins, and the lock is re-checked.
  const consumed = await req.payload.db.updateOne({
    collection: 'otp-codes',
    data: { consumedAt: new Date().toISOString(), invalidated: true },
    options: { atomic: true },
    req,
    where: {
      and: [
        { id: { equals: otp.id } },
        { consumedAt: { exists: false } },
        { invalidated: { equals: false } },
        { attempts: { less_than: settings.maxAttempts } },
      ],
    },
  })
  if (!consumed) return fail('invalid_code', 400)

  return null
}

/** Verifies a code, then creates a session: the web's cookie, or tokens for the mobile app. */
export const verifyOtp = async (
  req: PayloadRequest,
  {
    client = 'web',
    code,
    ip,
    mobile: input,
  }: { client?: 'app' | 'web'; code: unknown; ip: string | null; mobile: unknown },
): Promise<OtpFailure | { cookie?: string; ok: true; tokens?: AppTokens; user: User }> => {
  const mobile = normalizeIranMobile(input)
  if (!mobile) return fail('invalid_mobile', 400)
  const failure = await consumeOtp(req, { code, ip, mobile })
  if (failure) return failure

  // Deactivated between request and verify: no session. A new number registers here.
  const found = await userByMobile(req, mobile)
  if (blocked(found)) return fail('invalid_code', 400)
  const existing = found ?? (await registerUser(req, mobile))
  if (!existing || blocked(existing)) return fail('invalid_code', 400)

  const user = await req.payload.update({
    collection: 'users',
    data: { lastLoginAt: new Date().toISOString() },
    id: existing.id,
    overrideAccess: true,
    context: { skipActivity: true },
    req,
  })

  if (client === 'app') return { ok: true, tokens: await createAppSession(req, user), user }
  const { cookie } = await createUserSession(req, user)
  return { cookie, ok: true, user }
}
