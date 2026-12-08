'use client'

import type { User } from '@/payload-types'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'

/** An error answer from the sign-in endpoints (`src/endpoints/auth`): its code and wait time. */
export class AuthRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'AuthRequestError'
  }
}

export type OtpRequestResult = {
  channel: 'bale' | 'sms'
  devCode?: string
  expiresInSeconds: number
  mobile: string
  resendInSeconds: number
}

type RequestOtp = (mobile: string) => Promise<OtpRequestResult> // eslint-disable-line no-unused-vars
type VerifyOtp = (args: { code: string; mobile: string }) => Promise<User> // eslint-disable-line no-unused-vars
type Logout = () => Promise<void>

type AuthContext = {
  logout: Logout
  requestOtp: RequestOtp
  setUser: (user: User | null) => void // eslint-disable-line no-unused-vars
  status: 'loggedIn' | 'loggedOut' | undefined
  user?: User | null
  verifyOtp: VerifyOtp
}

const Context = createContext({} as AuthContext)

// Same origin: the session cookie is first-party, so these calls never go to another host.
const API = ''

const postJson = async (path: string, body?: unknown) => {
  const res = await fetch(`${API}${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    throw new AuthRequestError(
      typeof data.message === 'string' ? data.message : `Error ${res.status}`,
      typeof data.error === 'string' ? data.error : undefined,
      typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined,
    )
  }
  return data
}

/**
 * Users sign in with mobile + one-time code (`/api/auth/otp/*`); there is no password and no
 * sign-up (accounts are created by the organization's owner/admins).
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>()

  // used to track the single event of logging in or logging out
  // useful for `useEffect` hooks that should only run once
  const [status, setStatus] = useState<'loggedIn' | 'loggedOut' | undefined>()

  const fetchMe = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/users/me`, {
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'GET',
      })
      const { user: meUser } = res.ok ? await res.json() : { user: null }
      setUser(meUser || null)
      return (meUser as User) || null
    } catch {
      setUser(null)
      return null
    }
  }, [])

  const requestOtp = useCallback<RequestOtp>(
    async (mobile) => (await postJson('/api/auth/otp/request', { mobile })) as OtpRequestResult,
    [],
  )

  const verifyOtp = useCallback<VerifyOtp>(
    async ({ code, mobile }) => {
      await postJson('/api/auth/otp/verify', { code, mobile })
      // The full user (with access-filtered fields) from the new session.
      const me = await fetchMe()
      if (!me) throw new AuthRequestError('Sign-in failed.')
      setStatus('loggedIn')
      return me
    },
    [fetchMe],
  )

  const logout = useCallback<Logout>(async () => {
    await postJson('/api/auth/logout')
    setUser(null)
    setStatus('loggedOut')
  }, [])

  useEffect(() => {
    void fetchMe().then((me) => setStatus(me ? 'loggedIn' : undefined))
  }, [fetchMe])

  return (
    <Context.Provider value={{ logout, requestOtp, setUser, status, user, verifyOtp }}>
      {children}
    </Context.Provider>
  )
}

export const useAuth = () => useContext(Context)
