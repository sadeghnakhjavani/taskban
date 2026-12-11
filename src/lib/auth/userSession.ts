import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'crypto'
import { jwtVerify, SignJWT } from 'jose'
import type { AuthStrategy, Payload, PayloadRequest } from 'payload'

import type { User } from '@/payload-types'

/**
 * User (OTP) sessions, ported from Shopedia without tenants. Users have no password, so Payload's
 * local JWT strategy (which refuses collections without a local strategy) is replaced by this one:
 *
 * - a signed JWT (HS256, PAYLOAD_SECRET) in its own HttpOnly cookie, separate from the admin cookie,
 *   or `Authorization: Bearer` for the mobile app;
 * - claims `sub` (user id), `sid` (session id);
 * - the session must still exist on the user (logout/revocation is immediate);
 * - inactive users and bots never authenticate this way.
 */
export const USER_SESSION_COOKIE = 'taskban-session'
export const USER_SESSION_TTL_SECONDS = 14 * 24 * 60 * 60
const MAX_SESSIONS = 10
const ISSUER = 'taskban'
const AUDIENCE = 'taskban:users'

const secretKey = (payload: Payload) => new TextEncoder().encode(payload.secret)

type Session = NonNullable<User['sessions']>[number]

const activeSessions = (sessions: User['sessions'], now = Date.now()) =>
  (sessions ?? []).filter((session) => new Date(session.expiresAt).getTime() > now)

/** Saves the user's sessions without touching their other fields. */
const saveSessions = (req: PayloadRequest, userId: number, sessions: Session[]) =>
  req.payload.update({
    collection: 'users',
    data: { sessions },
    id: userId,
    overrideAccess: true,
    context: { skipActivity: true },
    req,
  })

/** Creates a web session on the user and returns the signed token and Set-Cookie header value. */
export const createUserSession = async (req: PayloadRequest, user: User) => {
  const sid = randomUUID()
  const now = Date.now()
  const expiresAt = new Date(now + USER_SESSION_TTL_SECONDS * 1000)
  await saveSessions(req, user.id, [
    ...activeSessions(user.sessions, now).slice(-(MAX_SESSIONS - 1)),
    { createdAt: new Date(now).toISOString(), expiresAt: expiresAt.toISOString(), id: sid },
  ])

  const token = await new SignJWT({ sid })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secretKey(req.payload))

  return { cookie: sessionCookie(token, USER_SESSION_TTL_SECONDS), sid, token }
}

export const APP_ACCESS_TTL_SECONDS = 15 * 60
const APP_SESSION_TTL_SECONDS = 60 * 24 * 60 * 60
/** A retry after a lost response (mobile networks) may repeat the previous refresh token. */
const REFRESH_GRACE_MS = 30_000

const hashRefreshSecret = (secret: string) => createHash('sha256').update(secret).digest('hex')

const sameHash = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

const appAccessToken = (req: PayloadRequest, userId: number, sid: string) =>
  new SignJWT({ sid })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${APP_ACCESS_TTL_SECONDS}s`)
    .sign(secretKey(req.payload))

const newRefreshSecret = () => randomBytes(32).toString('base64url')

export type AppTokens = { accessToken: string; expiresIn: number; refreshToken: string }

/**
 * A mobile app session (Flutter): a short-lived JWT for `Authorization: Bearer` and a rotating
 * refresh token (`<userId>.<sessionId>.<secret>`, only its hash is stored). It lives in the same
 * `sessions` list as the web's, so logout and revocation work the same.
 */
export const createAppSession = async (req: PayloadRequest, user: User): Promise<AppTokens> => {
  const sid = randomUUID()
  const secret = newRefreshSecret()
  const now = Date.now()
  await saveSessions(req, user.id, [
    ...activeSessions(user.sessions, now).slice(-(MAX_SESSIONS - 1)),
    {
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + APP_SESSION_TTL_SECONDS * 1000).toISOString(),
      id: sid,
      refreshHash: hashRefreshSecret(secret),
    },
  ])
  return {
    accessToken: await appAccessToken(req, user.id, sid),
    expiresIn: APP_ACCESS_TTL_SECONDS,
    refreshToken: `${user.id}.${sid}.${secret}`,
  }
}

const usable = (user: User | null | undefined): user is User =>
  Boolean(user && user.active !== false && user.kind !== 'bot')

/**
 * Exchanges a refresh token for new tokens. The previous token after the grace period means it
 * was copied: the session ends. Tokens older than that are only refused.
 */
export const rotateAppSession = async (
  req: PayloadRequest,
  refreshToken: unknown,
): Promise<AppTokens | null> => {
  const [rawUserId, sid, secret, extra] = typeof refreshToken === 'string' ? refreshToken.split('.') : []
  const userId = Number(rawUserId)
  if (!Number.isInteger(userId) || !sid || !secret || extra !== undefined) return null

  const user = await req.payload.findByID({
    collection: 'users',
    depth: 0,
    disableErrors: true,
    id: userId,
    overrideAccess: true,
    req,
  })
  if (!usable(user)) return null

  const now = Date.now()
  const sessions = activeSessions(user.sessions, now)
  const session = sessions.find((row) => row.id === sid)
  if (!session?.refreshHash) return null

  const hash = hashRefreshSecret(secret)
  const others = sessions.filter((row) => row.id !== sid)
  const isCurrent = sameHash(hash, session.refreshHash)
  const isPrevious = Boolean(session.previousRefreshHash && sameHash(hash, session.previousRefreshHash))
  const inGrace = isPrevious && now - new Date(session.rotatedAt ?? 0).getTime() <= REFRESH_GRACE_MS
  if (!isCurrent && !inGrace) {
    if (isPrevious) await saveSessions(req, userId, others)
    return null
  }

  const nextSecret = newRefreshSecret()
  await saveSessions(req, userId, [
    ...others,
    {
      ...session,
      expiresAt: new Date(now + APP_SESSION_TTL_SECONDS * 1000).toISOString(),
      refreshHash: hashRefreshSecret(nextSecret),
      // A retry keeps the original pair and clock, so the grace period cannot be stretched.
      ...(isCurrent ? { previousRefreshHash: hash, rotatedAt: new Date(now).toISOString() } : {}),
    },
  ])
  return {
    accessToken: await appAccessToken(req, userId, sid),
    expiresIn: APP_ACCESS_TTL_SECONDS,
    refreshToken: `${userId}.${sid}.${nextSecret}`,
  }
}

export const revokeUserSession = async (req: PayloadRequest, userId: number, sid: string) => {
  const user = await req.payload.findByID({
    collection: 'users',
    depth: 0,
    disableErrors: true,
    id: userId,
    overrideAccess: true,
    req,
  })
  if (!user) return
  await saveSessions(
    req,
    userId,
    activeSessions(user.sessions).filter((session) => session.id !== sid),
  )
}

/** Signs the user out of every session but `keepSid` (this browser). */
export const revokeOtherSessions = async (req: PayloadRequest, userId: number, keepSid: string) => {
  const user = await req.payload.findByID({
    collection: 'users',
    depth: 0,
    disableErrors: true,
    id: userId,
    overrideAccess: true,
    req,
  })
  if (!user) return
  await saveSessions(
    req,
    userId,
    activeSessions(user.sessions).filter((session) => session.id === keepSid),
  )
}

export const sessionCookie = (token: string, maxAgeSeconds: number) =>
  [
    `${USER_SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
  ].join('; ')

export const expiredSessionCookie = () => sessionCookie('', 0)

const readToken = (headers: Headers): string | null => {
  const cookie = headers.get('cookie')
  if (cookie) {
    for (const part of cookie.split(';')) {
      const [name, ...rest] = part.trim().split('=')
      if (name === USER_SESSION_COOKIE && rest.length) return rest.join('=')
    }
  }
  const authorization = headers.get('authorization')
  return authorization?.startsWith('Bearer ') ? authorization.slice(7) : null
}

export type UserTokenClaims = { sid: string; userId: number }

export const verifyUserToken = async (
  payload: Payload,
  token: string,
): Promise<UserTokenClaims | null> => {
  try {
    const { payload: claims } = await jwtVerify(token, secretKey(payload), {
      algorithms: ['HS256'],
      audience: AUDIENCE,
      issuer: ISSUER,
    })
    const userId = Number(claims.sub)
    if (!Number.isInteger(userId) || typeof claims.sid !== 'string') return null
    return { sid: claims.sid, userId }
  } catch {
    return null
  }
}

/** Payload auth strategy for the `users` collection. */
export const userOtpStrategy: AuthStrategy = {
  name: 'otp-session',
  authenticate: async ({ headers, payload }) => {
    const token = readToken(headers)
    if (!token) return { user: null }

    const claims = await verifyUserToken(payload, token)
    if (!claims) return { user: null }

    const user = await payload.findByID({
      collection: 'users',
      depth: 0,
      disableErrors: true,
      id: claims.userId,
      overrideAccess: true,
    })
    if (!usable(user)) return { user: null }
    if (!activeSessions(user.sessions).some((session) => session.id === claims.sid))
      return { user: null }

    return {
      user: { ...user, _sid: claims.sid, _strategy: 'otp-session', collection: 'users' } as never,
    }
  },
}
