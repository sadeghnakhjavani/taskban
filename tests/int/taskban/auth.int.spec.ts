// @vitest-environment node
import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { Secret, TOTP } from 'otpauth'

import config from '@/payload.config'
import { adminTotpEndpoints } from '@/endpoints/adminTotp'
import { authEndpoints } from '@/endpoints/auth'
import { saveAdminRow } from '@/lib/auth/totp/session'
import { rotateAppSession } from '@/lib/auth/userSession'
import { peekMockOtp } from '@/lib/otp/providers/mock'
import { requestOtp, verifyOtp } from '@/lib/otp/service'
import { resetRateLimits } from '@/lib/rateLimit'
import type { User } from '@/payload-types'

let payload: Payload
let req: PayloadRequest

const MOBILE = '+989350000001'
const INACTIVE = '+989350000002'
const UNKNOWN = '+989350000009'
const ADMIN_EMAIL = 'totp-test@taskban.local'
const ADMIN_PASSWORD = 'correct horse battery staple'

const cookieOf = (setCookie: string | undefined) => (setCookie ?? '').split(';')[0]!

describe('auth: users (OTP) and admins (password + TOTP)', () => {
  let user: User

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    req = await createLocalReq({}, payload)
    for (const mobile of [MOBILE, INACTIVE, UNKNOWN]) {
      await payload.delete({ collection: 'users', where: { mobile: { equals: mobile } }, overrideAccess: true })
    }
    await payload.delete({ collection: 'admins', where: { email: { equals: ADMIN_EMAIL } }, overrideAccess: true })
    user = await payload.create({
      collection: 'users',
      data: { mobile: '09350000001', name: 'OTP User', kind: 'human' },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'users',
      data: { mobile: INACTIVE, name: 'Inactive', kind: 'human', active: false },
      overrideAccess: true,
    })
  })

  beforeEach(() => resetRateLimits())

  afterAll(async () => {
    for (const mobile of [MOBILE, INACTIVE, UNKNOWN]) {
      await payload.delete({ collection: 'users', where: { mobile: { equals: mobile } }, overrideAccess: true })
    }
    await payload.delete({ collection: 'admins', where: { email: { equals: ADMIN_EMAIL } }, overrideAccess: true })
  })

  it('inactive numbers get the same answer as everyone else, but no code', async () => {
    const res = await requestOtp(req, { ip: null, mobile: INACTIVE })
    expect(res.ok).toBe(true)
    expect(res.ok && res.sent).toBe(false)
    expect(peekMockOtp(INACTIVE)).toBeUndefined()
  })

  it('self-registration: a new number gets a code and its first sign-in creates a free-plan account', async () => {
    const res = await requestOtp(req, { ip: null, mobile: UNKNOWN })
    expect(res.ok && res.sent).toBe(true)
    // Requesting alone creates nothing.
    expect((await payload.count({ collection: 'users', where: { mobile: { equals: UNKNOWN } }, overrideAccess: true })).totalDocs).toBe(0)

    const verified = await verifyOtp(req, { code: peekMockOtp(UNKNOWN), ip: null, mobile: UNKNOWN })
    expect(verified.ok).toBe(true)
    const created = verified.ok ? verified.user : null
    expect(created?.mobile).toBe(UNKNOWN)
    // A free-plan account with a workspace of its own.
    expect(created?.plan).toBe('free')
    expect(created?.activeWorkspace).toBeTruthy()
    expect(created?.name ?? null).toBeNull()

    // Signing in again reuses the account.
    resetRateLimits()
    await requestOtp(req, { ip: null, mobile: UNKNOWN })
    const again = await verifyOtp(req, { code: peekMockOtp(UNKNOWN), ip: null, mobile: UNKNOWN })
    expect(again.ok && again.user.id).toBe(created?.id)
  })

  it('web: code → cookie session; wrong code refused; a code works once', async () => {
    const res = await requestOtp(req, { ip: null, mobile: '0935 000 0001' })
    expect(res.ok && res.sent).toBe(true)
    const code = peekMockOtp(MOBILE)!
    expect(code).toMatch(/^\d{6}$/)

    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0')
    const bad = await verifyOtp(req, { code: wrong, ip: null, mobile: MOBILE })
    expect(bad.ok).toBe(false)

    const good = await verifyOtp(req, { code, ip: null, mobile: MOBILE })
    expect(good.ok).toBe(true)
    const cookie = cookieOf(good.ok ? good.cookie : undefined)
    expect(cookie).toMatch(/^taskban-session=/)

    const again = await verifyOtp(req, { code, ip: null, mobile: MOBILE })
    expect(again.ok).toBe(false)

    const { user: authed } = await payload.auth({ headers: new Headers({ cookie }) })
    expect(authed?.collection).toBe('users')
    expect(authed?.id).toBe(user.id)
  })

  it('app: bearer token works; refresh rotates; a tampered refresh token is refused', async () => {
    await requestOtp(req, { ip: null, mobile: MOBILE })
    const res = await verifyOtp(req, { client: 'app', code: peekMockOtp(MOBILE), ip: null, mobile: MOBILE })
    expect(res.ok).toBe(true)
    const tokens = res.ok ? res.tokens! : null
    expect(tokens?.accessToken).toBeTruthy()

    const { user: authed } = await payload.auth({
      headers: new Headers({ authorization: `Bearer ${tokens!.accessToken}` }),
    })
    expect(authed?.id).toBe(user.id)

    const next = await rotateAppSession(req, tokens!.refreshToken)
    expect(next?.refreshToken).toBeTruthy()
    expect(next!.refreshToken).not.toBe(tokens!.refreshToken)
    expect(await rotateAppSession(req, `${tokens!.refreshToken}x`)).toBeNull()
  })

  it('deactivating a user ends their sessions immediately', async () => {
    await requestOtp(req, { ip: null, mobile: MOBILE })
    const res = await verifyOtp(req, { code: peekMockOtp(MOBILE), ip: null, mobile: MOBILE })
    const cookie = cookieOf(res.ok ? res.cookie : undefined)
    await payload.update({ collection: 'users', id: user.id, data: { active: false }, overrideAccess: true })
    const { user: authed } = await payload.auth({ headers: new Headers({ cookie }) })
    expect(authed).toBeNull()
    await payload.update({ collection: 'users', id: user.id, data: { active: true }, overrideAccess: true })
  })

  it('a users session never reaches the admin panel', async () => {
    await requestOtp(req, { ip: null, mobile: MOBILE })
    const res = await verifyOtp(req, { code: peekMockOtp(MOBILE), ip: null, mobile: MOBILE })
    const cookie = cookieOf(res.ok ? res.cookie : undefined)
    const { permissions } = await payload.auth({ headers: new Headers({ cookie }) })
    expect(permissions.canAccessAdmin).toBeFalsy()
  })

  it('admin: the password alone does not sign in; the session waits for a TOTP code', async () => {
    const admin = await payload.create({
      collection: 'admins',
      data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, role: 'admin' },
      overrideAccess: true,
    })
    // A new admin gets a 24-hour window to link an app.
    const row = await payload.findByID({ collection: 'admins', id: admin.id, overrideAccess: true })
    expect(row.totpEnrollUntil).toBeTruthy()

    const { token } = await payload.login({
      collection: 'admins',
      data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    })
    expect(token).toBeTruthy()
    const { user: authed } = await payload.auth({
      headers: new Headers({ cookie: `${payload.config.cookiePrefix}-token=${token}` }),
    })
    expect(authed).toBeNull() // pending until a code is entered

    // Without an app and with the window closed, the password is refused outright.
    await saveAdminRow(payload, admin.id, { totpEnrollUntil: null })
    await expect(
      payload.login({ collection: 'admins', data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } }),
    ).rejects.toThrow()
  })

  it('admin: link an app at first sign-in, then every sign-in needs a fresh code', async () => {
    await payload.delete({ collection: 'admins', where: { email: { equals: ADMIN_EMAIL } }, overrideAccess: true })
    await payload.create({
      collection: 'admins',
      data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, role: 'admin' },
      overrideAccess: true,
    })
    const tokenCookie = (token?: string) => `${payload.config.cookiePrefix}-token=${token}`
    const call = async (path: string, cookie: string, body: Record<string, unknown>) => {
      const endpoint = adminTotpEndpoints.find((e) => e.path === path)!
      const r = await createLocalReq({}, payload)
      r.headers = new Headers({ cookie })
      r.json = async () => body
      const res = await endpoint.handler(r)
      return { status: res.status, data: (await res.json()) as Record<string, unknown> }
    }
    const signIn = async () =>
      tokenCookie((await payload.login({ collection: 'admins', data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } })).token)
    const me = async (cookie: string) => (await payload.auth({ headers: new Headers({ cookie }) })).user

    // 1st sign-in: pending; link an app (setup → confirm) right after the password.
    const first = await signIn()
    expect(await me(first)).toBeNull()
    const setup = await call('/totp/setup', first, { name: 'Test phone' })
    expect(setup.status).toBe(200)
    const totp = new TOTP({ period: 30, secret: Secret.fromBase32(setup.data.secret as string) })
    const confirm = await call('/totp/confirm', first, { code: totp.generate(), id: setup.data.id })
    expect(confirm.status).toBe(200)
    expect((await me(first))?.collection).toBe('admins')

    // 2nd sign-in: pending again; the code already used is refused (no replay)…
    const second = await signIn()
    expect(await me(second)).toBeNull()
    expect((await call('/totp/verify', second, { code: totp.generate() })).status).toBe(400)
    // …the next step's code is accepted (±1 step window) and releases the session.
    const next = totp.generate({ timestamp: Date.now() + 30_000 })
    expect((await call('/totp/verify', second, { code: next })).status).toBe(200)
    expect((await me(second))?.collection).toBe('admins')

    // Without a pending session, verify refuses.
    expect((await call('/totp/verify', 'nothing=1', { code: next })).status).toBe(401)
  })

  it('REST: request/verify/logout as the login form uses them', async () => {
    const call = async (path: string, body?: Record<string, unknown>, cookie?: string) => {
      const endpoint = authEndpoints.find((e) => e.path === path)!
      const r = await createLocalReq({}, payload)
      r.headers = new Headers(cookie ? { cookie } : {})
      if (cookie) r.user = (await payload.auth({ headers: r.headers })).user
      r.json = async () => body ?? {}
      const res = await endpoint.handler(r)
      return { res, data: (await res.json()) as Record<string, unknown> }
    }

    const inactive = await call('/auth/otp/request', { mobile: '09350000002' })
    const known = await call('/auth/otp/request', { mobile: '09350000001' })
    expect(inactive.res.status).toBe(200)
    expect(known.res.status).toBe(200)
    expect(known.data.devCode).toMatch(/^\d{6}$/)
    expect(inactive.data.devCode).toBeUndefined()
    const { devCode: _d, ...knownShape } = known.data
    expect(Object.keys(inactive.data).sort()).toEqual(Object.keys(knownShape).sort())

    const verify = await call('/auth/otp/verify', { code: known.data.devCode, mobile: '+989350000001' })
    expect(verify.res.status).toBe(200)
    const setCookie = verify.res.headers.get('set-cookie') ?? ''
    expect(setCookie).toMatch(/^taskban-session=.+HttpOnly/)
    const cookie = setCookie.split(';')[0]!
    expect((await payload.auth({ headers: new Headers({ cookie }) })).user?.id).toBe(user.id)

    const out = await call('/auth/logout', undefined, cookie)
    expect(out.res.status).toBe(200)
    expect((await payload.auth({ headers: new Headers({ cookie }) })).user).toBeNull()
  })
})
