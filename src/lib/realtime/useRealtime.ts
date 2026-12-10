'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * A live room on the realtime server (`realtime/`, protocol in `realtime/protocol.ts`): connects
 * with a fresh ticket, reconnects with backoff, tracks who's in the room, and sends/receives
 * frames. Generic on purpose: the whiteboard uses it now, a messenger later (any room kind).
 */
export type RealtimeMember = {
  avatar: null | string
  color: string
  id: string
  name: string
  role: 'edit' | 'view'
  userId: string
}

export type RealtimeFrame = { data?: unknown; from?: string; type: string }

export type RealtimeStatus = 'closed' | 'connecting' | 'gone' | 'open'

type TicketResult = { error?: string; ticket?: string }

const URL_BASE = process.env.NEXT_PUBLIC_REALTIME_URL || ''

export function useRealtime({
  enabled = true,
  getTicket,
  onFrame,
}: {
  enabled?: boolean
  /** Asked on every (re)connect: access can change between connections. `error: 'gone'` stops. */
  getTicket: () => Promise<TicketResult>
  onFrame: (frame: RealtimeFrame) => void // eslint-disable-line no-unused-vars
}) {
  const [status, setStatus] = useState<RealtimeStatus>('connecting')
  const [members, setMembers] = useState<RealtimeMember[]>([])
  const [self, setSelf] = useState<null | RealtimeMember>(null)
  const socket = useRef<null | WebSocket>(null)
  const frameRef = useRef(onFrame)
  const ticketRef = useRef(getTicket)
  frameRef.current = onFrame
  ticketRef.current = getTicket

  useEffect(() => {
    if (!enabled || !URL_BASE) {
      setStatus('closed')
      return
    }
    let stopped = false
    let attempt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let ping: ReturnType<typeof setInterval> | undefined
    let pending = false

    const retry = () => {
      if (stopped) return
      setStatus('connecting')
      const wait = Math.min(15_000, 500 * 2 ** attempt) * (0.75 + Math.random() / 2)
      attempt += 1
      timer = setTimeout(connect, wait)
    }

    const connect = async () => {
      if (stopped || pending) return
      pending = true
      const result = await ticketRef.current().catch(() => ({ error: 'network' }) as TicketResult)
      pending = false
      if (stopped) return
      if (result.error === 'gone') return void setStatus('gone')
      if (!result.ticket) return retry()
      const ws = new WebSocket(`${URL_BASE}${URL_BASE.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(result.ticket)}`)
      socket.current = ws
      ws.onopen = () => {
        attempt = 0
        setStatus('open')
        ping = setInterval(() => ws.readyState === ws.OPEN && ws.send('{"type":"ping"}'), 25_000)
      }
      ws.onmessage = (event) => {
        let frame: RealtimeFrame
        try {
          frame = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (frame.type === 'welcome') {
          const d = frame.data as { members: RealtimeMember[]; self: RealtimeMember }
          setSelf(d.self)
          setMembers(d.members)
        } else if (frame.type === 'presence') {
          setMembers((frame.data as { members: RealtimeMember[] }).members)
        } else if (frame.type === 'pong') return
        frameRef.current(frame)
      }
      ws.onclose = (event) => {
        clearInterval(ping)
        if (socket.current === ws) socket.current = null
        setMembers([])
        if (stopped) return
        // 4401: the ticket was refused (expired between issue and connect, or revoked): a new
        // ticket decides whether access is gone.
        if (event.code === 4404) return void setStatus('gone')
        retry()
      }
    }

    void connect()
    const wake = () => {
      // Back from sleep or offline: don't wait for the backoff timer.
      if (!socket.current && !pending && !stopped && document.visibilityState === 'visible') {
        clearTimeout(timer)
        attempt = 0
        void connect()
      }
    }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      stopped = true
      clearTimeout(timer)
      clearInterval(ping)
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
      socket.current?.close(1000)
      socket.current = null
    }
  }, [enabled])

  /** Sends a frame to the room (or to one member with `to`); false while offline. */
  const send = useCallback((type: string, data?: unknown, to?: string) => {
    const ws = socket.current
    if (!ws || ws.readyState !== ws.OPEN) return false
    ws.send(JSON.stringify(to ? { data, to, type } : { data, type }))
    return true
  }, [])

  return { members, self, send, status }
}
