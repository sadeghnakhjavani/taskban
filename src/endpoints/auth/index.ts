import type { Endpoint, PayloadRequest } from 'payload'

import { systemReq } from '@/lib/auth/systemReq'
import { setLastSeen } from '@/lib/presence'
import { expiredSessionCookie, revokeUserSession, rotateAppSession } from '@/lib/auth/userSession'
import { clientIpFromHeaders } from '@/lib/http/clientIp'
import { normalizeIranMobile } from '@/lib/mobile/normalize'
import { getOtpMode } from '@/lib/otp/providers'
import { peekMockOtp } from '@/lib/otp/providers/mock'
import { createPowChallenge } from '@/lib/otp/pow'
import { type OtpErrorCode, requestOtp, verifyOtp } from '@/lib/otp/service'
import { rateLimit } from '@/lib/rateLimit'

const MESSAGES: Record<OtpErrorCode | 'bad_request' | 'invalid_token', string> = {
  bad_request: 'درخواست نامعتبر است.',
  captcha_required: 'لطفاً بررسی ضدربات را کامل کنید و دوباره امتحان کنید.',
  delivery_failed: 'ارسال کد ممکن نشد. کمی بعد دوباره امتحان کنید.',
  invalid_code: 'کد نادرست است یا منقضی شده.',
  invalid_mobile: 'شماره موبایل معتبر نیست.',
  invalid_token: 'نشست تمام شده. دوباره وارد شوید.',
  rate_limited: 'درخواست‌ها بیش از حد مجاز بود. کمی بعد دوباره امتحان کنید.',
  too_many_attempts: 'تلاش‌های ناموفق زیاد بود. کد جدید بگیرید.',
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, {
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...headers },
    status,
  })

const error = (code: keyof typeof MESSAGES, status: number, retryAfterSeconds?: number) =>
  json(
    { error: code, message: MESSAGES[code], ...(retryAfterSeconds ? { retryAfterSeconds } : {}) },
    status,
    retryAfterSeconds ? { 'Retry-After': String(retryAfterSeconds) } : {},
  )

const readBody = async (req: PayloadRequest): Promise<Record<string, unknown> | null> => {
  try {
    const body = await req.json?.()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const REFRESH_PER_IP = { limit: 300, windowSeconds: 10 * 60 }

const exposeDevCode = () => getOtpMode() === 'mock' && process.env.NODE_ENV !== 'production'

/**
 * `users` sign-in: mobile + one-time code (no password). Only existing, active users can sign in;
 * accounts are created by org owners/admins. Panel admins (`admins`) use password + TOTP instead.
 */
export const authEndpoints: Endpoint[] = [
  {
    // Asked for after a `captcha_required` answer: solve it, then repeat the request with `pow`.
    path: '/auth/otp/challenge',
    method: 'get',
    handler: async (req) => json(createPowChallenge(req.payload.secret)),
  },
  {
    path: '/auth/otp/request',
    method: 'post',
    handler: async (req) => {
      const body = await readBody(req)
      if (!body) return error('bad_request', 400)

      const result = await requestOtp(await systemReq(req), {
        ip: clientIpFromHeaders(req.headers),
        mobile: body.mobile,
        pow: body.pow,
      })
      if (!result.ok) return error(result.error, result.status, result.retryAfterSeconds)

      const mobile = normalizeIranMobile(body.mobile)!
      return json({
        channel: result.channel,
        expiresInSeconds: result.expiresInSeconds,
        mobile,
        resendInSeconds: result.resendInSeconds,
        // Mock mode outside production only: lets local logins and tests complete.
        ...(exposeDevCode() && result.sent ? { devCode: peekMockOtp(mobile) } : {}),
      })
    },
  },
  {
    path: '/auth/otp/verify',
    method: 'post',
    handler: async (req) => {
      const body = await readBody(req)
      if (!body) return error('bad_request', 400)

      const result = await verifyOtp(await systemReq(req), {
        code: body.code,
        ip: clientIpFromHeaders(req.headers),
        mobile: body.mobile,
      })
      if (!result.ok) return error(result.error, result.status, result.retryAfterSeconds)

      const { id, mobile, name } = result.user
      return json({ user: { id, mobile, name } }, 200, { 'Set-Cookie': result.cookie ?? '' })
    },
  },
  // The mobile app (Flutter): tokens in the body, no cookies. Sign-out: `/auth/logout` with its Bearer token.
  {
    path: '/mobile/v1/auth/verify',
    method: 'post',
    handler: async (req) => {
      const body = await readBody(req)
      if (!body) return error('bad_request', 400)

      const result = await verifyOtp(await systemReq(req), {
        client: 'app',
        code: body.code,
        ip: clientIpFromHeaders(req.headers),
        mobile: body.mobile,
      })
      if (!result.ok) return error(result.error, result.status, result.retryAfterSeconds)

      const { id, mobile, name } = result.user
      return json({ ...result.tokens, user: { id, mobile, name } })
    },
  },
  {
    path: '/mobile/v1/auth/refresh',
    method: 'post',
    handler: async (req) => {
      const ip = clientIpFromHeaders(req.headers)
      if (ip) {
        const limited = await rateLimit(`auth:refresh:ip:${ip}`, REFRESH_PER_IP)
        if (!limited.allowed) return error('rate_limited', 429, limited.retryAfterSeconds)
      }
      const body = await readBody(req)
      if (!body) return error('bad_request', 400)

      const tokens = await rotateAppSession(await systemReq(req), body.refreshToken)
      return tokens ? json(tokens) : error('invalid_token', 401)
    },
  },
  {
    path: '/auth/logout',
    method: 'post',
    handler: async (req) => {
      const user = req.user as
        ({ _sid?: string; collection?: string; id: number } & Record<string, unknown>) | null
      if (user?.collection === 'users' && user._sid) {
        await revokeUserSession(await systemReq(req), user.id, user._sid)
        // Signing out turns the green dot off at once (another open tab turns it on again).
        await setLastSeen(req.payload, user.id, null)
      }
      return json({ ok: true }, 200, { 'Set-Cookie': expiredSessionCookie() })
    },
  },
]
