'use client'

import { useCallback, useEffect, useState } from 'react'

import { shiftDays } from '@/lib/calendar'

import type { CalItem } from './CalendarViews'

/**
 * Google Calendar, read in the browser: Google Identity Services hands the page a short-lived
 * access token (read-only scope) and the page reads the Calendar API itself. Nothing goes through
 * our server, which cannot reach Google from Iran, and no client secret or refresh token is kept.
 * The token lives for the tab's session (about an hour); after that one click reconnects, without
 * the consent screen.
 */

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || ''
const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
const API = 'https://www.googleapis.com/calendar/v3'
const GIS_SRC = 'https://accounts.google.com/gsi/client'
/** This tab's token: `{ exp, token }` in sessionStorage. */
const TOKEN_KEY = 'tb-gcal-token'
/** Set once the user has connected: later connects skip the consent screen. */
const LINKED_KEY = 'tb-gcal-linked'
/** Events read around today. */
const BACK_DAYS = 120
const AHEAD_DAYS = 240

type TokenResponse = { access_token?: string; error?: string; expires_in?: number | string }
type TokenClient = { requestAccessToken: (options?: { prompt?: string }) => void }
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        callback: (response: TokenResponse) => void
        client_id: string
        error_callback?: (error: { type?: string }) => void
        scope: string
      }) => TokenClient
      revoke: (token: string, done?: () => void) => void
    }
  }
}

/** One of the user's Google calendars. */
export type GoogleCal = { color: string; id: string; name: string; selected: boolean }
export type GoogleStatus = 'connecting' | 'expired' | 'off' | 'on' | 'unavailable'

type GEvent = {
  end?: { date?: string; dateTime?: string }
  htmlLink?: string
  id: string
  start?: { date?: string; dateTime?: string }
  status?: string
  summary?: string
}

const store = {
  get: (s: Storage | undefined, key: string) => {
    try {
      return s?.getItem(key) ?? null
    } catch {
      return null
    }
  },
  set: (s: Storage | undefined, key: string, value: null | string) => {
    try {
      if (value === null) s?.removeItem(key)
      else s?.setItem(key, value)
    } catch {
      // Private mode or blocked storage: it just won't be remembered.
    }
  },
}
const session = () => (typeof window === 'undefined' ? undefined : window.sessionStorage)
const local = () => (typeof window === 'undefined' ? undefined : window.localStorage)

const savedToken = (): null | string => {
  const raw = store.get(session(), TOKEN_KEY)
  if (!raw) return null
  try {
    const { exp, token } = JSON.parse(raw) as { exp: number; token: string }
    return exp > Date.now() + 60_000 ? token : null
  } catch {
    return null
  }
}

let gisLoading: null | Promise<Gis> = null
const loadGis = (): Promise<Gis> => {
  const ready = () => (window as unknown as { google?: Gis }).google
  if (ready()?.accounts?.oauth2) return Promise.resolve(ready()!)
  gisLoading ??= new Promise<Gis>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.onload = () => (ready()?.accounts?.oauth2 ? resolve(ready()!) : reject(new Error('gis')))
    script.onerror = () => {
      gisLoading = null
      script.remove()
      reject(new Error('gis'))
    }
    document.head.append(script)
  })
  return gisLoading
}

class Unauthorized extends Error {}

const get = async <T>(token: string, path: string, params: Record<string, string> = {}) => {
  const url = new URL(`${API}${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 401) throw new Unauthorized()
  if (!res.ok) throw new Error(`google ${res.status}`)
  return (await res.json()) as T
}

/** A Google all-day date (`YYYY-MM-DD`) as the viewer's local midnight. */
const localDay = (date: string, shift = 0) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return shiftDays(new Date(y, m - 1, d), shift)
}

/** A Google event on our calendar, with the Google calendar it is on. */
export type GoogleItem = CalItem & { calendarId: string }

const toItem = (event: GEvent, cal: GoogleCal, untitled: string): GoogleItem | null => {
  if (event.status === 'cancelled' || !event.start) return null
  const allDay = Boolean(event.start.date)
  const start = allDay ? localDay(event.start.date!) : new Date(event.start.dateTime!)
  if (Number.isNaN(start.getTime())) return null
  // Google's all-day end is the day after; ours is the last day itself.
  const end = allDay
    ? event.end?.date && localDay(event.end.date, -1).toISOString()
    : event.end?.dateTime
  const link = event.htmlLink
  return {
    allDay,
    calendarId: cal.id,
    color: cal.color,
    end: end || null,
    key: `g:${cal.id}:${event.id}`,
    kind: 'google',
    onOpen: link ? () => window.open(link, '_blank', 'noopener,noreferrer') : undefined,
    start: start.toISOString(),
    sub: cal.name,
    title: event.summary?.trim() || untitled,
  }
}

/** The user's Google calendars and their events around today, and the controls to connect. */
export const useGoogleCalendar = (untitled: string) => {
  const [status, setStatus] = useState<GoogleStatus>('off')
  const [token, setToken] = useState<null | string>(null)
  const [calendars, setCalendars] = useState<GoogleCal[]>([])
  const [items, setItems] = useState<GoogleItem[]>([])
  const [error, setError] = useState<null | 'auth' | 'load'>(null)

  // After mount (storage is browser-only): this tab's token, or "expired" if connected before.
  useEffect(() => {
    if (!CLIENT_ID) return setStatus('unavailable')
    const saved = savedToken()
    if (saved) {
      setToken(saved)
      setStatus('on')
    } else if (store.get(local(), LINKED_KEY)) setStatus('expired')
  }, [])

  const drop = useCallback((next: GoogleStatus) => {
    store.set(session(), TOKEN_KEY, null)
    setToken(null)
    setStatus(next)
  }, [])

  // Read the calendars, then each one's events.
  useEffect(() => {
    if (!token) return
    let live = true
    ;(async () => {
      try {
        const list = await get<{
          items?: {
            backgroundColor?: string
            id: string
            primary?: boolean
            selected?: boolean
            summary?: string
            summaryOverride?: string
          }[]
        }>(token, '/users/me/calendarList', { minAccessRole: 'reader' })
        const cals: GoogleCal[] = (list.items ?? [])
          .map((c) => ({
            color: c.backgroundColor || '#4285F4',
            id: c.id,
            name: c.summaryOverride || c.summary || c.id,
            primary: Boolean(c.primary),
            selected: c.selected !== false,
          }))
          .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
          .map(({ primary: _p, ...c }) => c)
        if (!live) return
        setCalendars(cals)
        const now = new Date()
        const range = {
          maxResults: '2500',
          orderBy: 'startTime',
          singleEvents: 'true',
          timeMax: shiftDays(now, AHEAD_DAYS).toISOString(),
          timeMin: shiftDays(now, -BACK_DAYS).toISOString(),
        }
        const pages = await Promise.all(
          cals.map((cal) =>
            get<{ items?: GEvent[] }>(
              token,
              `/calendars/${encodeURIComponent(cal.id)}/events`,
              range,
            )
              .then((page) => (page.items ?? []).map((e) => toItem(e, cal, untitled)))
              // One calendar that fails (e.g. a removed shared one) should not hide the others.
              .catch((e) => {
                if (e instanceof Unauthorized) throw e
                return []
              }),
          ),
        )
        if (!live) return
        setItems(pages.flat().filter((i): i is GoogleItem => i !== null))
        setError(null)
      } catch (e) {
        if (!live) return
        if (e instanceof Unauthorized) drop('expired')
        else setError('load')
      }
    })()
    return () => {
      live = false
    }
  }, [token, untitled, drop])

  const connect = useCallback(async () => {
    if (!CLIENT_ID) return
    setStatus('connecting')
    setError(null)
    let gis: Gis
    try {
      gis = await loadGis()
    } catch {
      setError('load')
      setStatus(store.get(local(), LINKED_KEY) ? 'expired' : 'off')
      return
    }
    const back = () => setStatus(store.get(local(), LINKED_KEY) ? 'expired' : 'off')
    const client = gis.accounts.oauth2.initTokenClient({
      callback: (res) => {
        if (res.error || !res.access_token) {
          setError('auth')
          return back()
        }
        const seconds = Number(res.expires_in) || 3599
        store.set(
          session(),
          TOKEN_KEY,
          JSON.stringify({ exp: Date.now() + seconds * 1000, token: res.access_token }),
        )
        store.set(local(), LINKED_KEY, '1')
        setToken(res.access_token)
        setStatus('on')
      },
      client_id: CLIENT_ID,
      // The popup was closed or blocked.
      error_callback: () => back(),
      scope: SCOPE,
    })
    client.requestAccessToken({ prompt: store.get(local(), LINKED_KEY) ? '' : 'consent' })
  }, [])

  const disconnect = useCallback(() => {
    const google = (window as unknown as { google?: Gis }).google
    if (token) google?.accounts?.oauth2?.revoke(token)
    store.set(local(), LINKED_KEY, null)
    setCalendars([])
    setItems([])
    setError(null)
    drop('off')
  }, [token, drop])

  return { calendars, connect, disconnect, error, items, status }
}
