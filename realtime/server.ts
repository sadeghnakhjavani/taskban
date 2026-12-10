import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import { jwtVerify } from 'jose'
import { WebSocketServer, type RawData, type WebSocket } from 'ws'
import { Bucket } from './rateLimit'
import { colorFor, Room, send, type Member } from './room'
import { CLOSE, CORE, type ClientEnvelope, type ErrorCode, type TicketClaims } from './protocol'
import type { MessageRule, RoomModule } from './modules/types'
import { whiteboard } from './modules/whiteboard'

export type RealtimeOptions = {
  /** HS256 key shared with the Next.js app (`REALTIME_SECRET`). */
  secret: string
  /** 0 picks a free port (tests). */
  port?: number
  host?: string
  modules?: RoomModule[]
  /** Larger frames close the socket with 1009. */
  maxPayload?: number
  /** Ping interval; a socket that missed the previous pong is dropped. */
  heartbeatMs?: number
  rate?: {
    /** Frames: burst and sustained per second. */
    burst: number
    perSecond: number
    /** Bytes: burst and sustained per second. */
    bytesBurst: number
    bytesPerSecond: number
    /** Dropped frames tolerated (burst, per second) before closing with 4429. */
    strikeBurst: number
    strikePerSecond: number
  }
  log?: (msg: string) => void
}

export type RealtimeServer = {
  port: number
  /** Live room count / members, for tests and `/health`. */
  stats: () => { rooms: number; sockets: number }
  close: () => Promise<void>
}

const ROOM_RE = /^([a-z][a-z0-9_-]{0,31}):([A-Za-z0-9_-]{1,128})$/
const TYPE_RE = /^[A-Za-z][\w:.-]{0,63}$/

const DEFAULT_RATE: NonNullable<RealtimeOptions['rate']> = {
  burst: 200,
  perSecond: 100,
  bytesBurst: 8 * 1024 * 1024,
  bytesPerSecond: 4 * 1024 * 1024,
  strikeBurst: 300,
  strikePerSecond: 20,
}

type Conn = {
  member: Member
  room: Room
  alive: boolean
  frames: Bucket
  bytes: Bucket
  strikes: Bucket
  lastRateError: number
}

export async function verifyTicket(token: string, key: Uint8Array): Promise<TicketClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'], clockTolerance: 5 })
    const { sub, name, avatar, room, role } = payload as Record<string, unknown>
    if (typeof sub !== 'string' || !sub) return null
    if (typeof room !== 'string') return null
    if (role !== 'edit' && role !== 'view') return null
    // `exp` is mandatory: tickets are meant to live ~60 s.
    if (typeof payload.exp !== 'number') return null
    return {
      sub,
      room,
      role,
      name: typeof name === 'string' ? name.slice(0, 120) : '',
      avatar: typeof avatar === 'string' ? avatar : null,
    }
  } catch {
    return null
  }
}

export function startRealtimeServer(opts: RealtimeOptions): Promise<RealtimeServer> {
  if (!opts.secret) throw new Error('realtime: secret is required (REALTIME_SECRET)')
  const key = new TextEncoder().encode(opts.secret)
  const modules = new Map((opts.modules ?? [whiteboard]).map((m) => [m.kind, m]))
  const rate = opts.rate ?? DEFAULT_RATE
  const log = opts.log ?? (() => {})
  const rooms = new Map<string, Room>()
  const conns = new Map<WebSocket, Conn>()

  const http: Server = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, sockets: conns.size }))
      return
    }
    res.writeHead(426, { 'content-type': 'text/plain' }).end('Upgrade Required')
  })

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: opts.maxPayload ?? 2 * 1024 * 1024,
    // Excalidraw payloads are JSON and compress well, but deflate costs latency and memory
    // per socket; nginx/TLS dominate anyway. Keep it off.
    perMessageDeflate: false,
  })

  const closeWith = (req: IncomingMessage, sock: Duplex, head: Buffer, code: number, why: string) => {
    // Browsers hide HTTP statuses of failed upgrades; a close code is what the client can read.
    wss.handleUpgrade(req, sock, head, (ws) => ws.close(code, why))
  }

  http.on('upgrade', (req, sock, head) => {
    sock.on('error', () => sock.destroy())
    const url = new URL(req.url ?? '/', 'http://x')
    const ticket = url.searchParams.get('ticket')
    void (async () => {
      const claims = ticket ? await verifyTicket(ticket, key) : null
      if (!claims) return closeWith(req, sock, head, CLOSE.unauthorized, 'bad ticket')
      const match = ROOM_RE.exec(claims.room)
      const mod = match && modules.get(match[1]!)
      if (!mod) return closeWith(req, sock, head, CLOSE.badRoom, 'unknown room')
      wss.handleUpgrade(req, sock, head, (ws) => join(ws, claims, mod))
    })()
  })

  function join(ws: WebSocket, claims: TicketClaims, mod: RoomModule) {
    let room = rooms.get(claims.room)
    if (!room) rooms.set(claims.room, (room = new Room(claims.room, mod)))
    const member: Member = {
      id: randomBytes(6).toString('base64url'),
      userId: claims.sub,
      name: claims.name,
      avatar: claims.avatar,
      role: claims.role,
      color: colorFor(claims.sub),
      socket: ws,
    }
    const conn: Conn = {
      member,
      room,
      alive: true,
      frames: new Bucket(rate.burst, rate.perSecond),
      bytes: new Bucket(rate.bytesBurst, rate.bytesPerSecond),
      strikes: new Bucket(rate.strikeBurst, rate.strikePerSecond),
      lastRateError: 0,
    }
    conns.set(ws, conn)
    room.members.set(member.id, member)

    const { socket: _s, ...self } = member
    send(ws, { type: CORE.welcome, data: { self, members: room.list() } })
    room.broadcast({ type: CORE.presence, data: { members: room.list() } }, member.id)
    mod.onJoin?.(room, member)
    log(`join ${room.name} ${member.userId} (${member.role}) → ${room.members.size}`)

    ws.on('pong', () => (conn.alive = true))
    ws.on('message', (raw, isBinary) => onMessage(conn, raw, isBinary))
    ws.on('error', () => ws.terminate())
    ws.on('close', () => leave(ws))
  }

  function leave(ws: WebSocket) {
    const conn = conns.get(ws)
    if (!conn) return
    conns.delete(ws)
    const { room, member } = conn
    room.members.delete(member.id)
    room.module.onLeave?.(room, member)
    if (room.members.size === 0) rooms.delete(room.name)
    else room.broadcast({ type: CORE.presence, data: { members: room.list() } })
    log(`leave ${room.name} ${member.userId} → ${room.members.size}`)
  }

  function fail(conn: Conn, code: ErrorCode, message: string, ref?: string) {
    send(conn.member.socket, { type: CORE.error, data: { code, message, ref } })
  }

  function onMessage(conn: Conn, raw: RawData, isBinary: boolean) {
    conn.alive = true
    const size = Array.isArray(raw)
      ? raw.reduce((n, b) => n + b.length, 0)
      : raw instanceof ArrayBuffer
        ? raw.byteLength
        : raw.length
    if (!conn.frames.take() || !conn.bytes.take(size)) {
      if (!conn.strikes.take()) {
        conn.member.socket.close(CLOSE.rateLimited, 'rate limited')
        return
      }
      const now = Date.now()
      if (now - conn.lastRateError > 1000) {
        conn.lastRateError = now
        fail(conn, 'rate_limited', 'Too many messages; some were dropped')
      }
      return
    }
    if (isBinary) return fail(conn, 'bad_envelope', 'Binary frames are not supported')

    let msg: ClientEnvelope
    try {
      msg = JSON.parse(raw.toString())
    } catch {
      return fail(conn, 'bad_json', 'Frame is not JSON')
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string' || !TYPE_RE.test(msg.type)) {
      return fail(conn, 'bad_envelope', 'Expected { type, data }')
    }
    // `to` may sit on the envelope (canonical) or inside `data`.
    const dataTo = (msg.data as { to?: unknown } | null | undefined)?.to
    const to = typeof msg.to === 'string' ? msg.to : typeof dataTo === 'string' ? dataTo : undefined

    if (msg.type === CORE.ping) {
      send(conn.member.socket, { type: CORE.pong, data: msg.data })
      return
    }

    const { room, member } = conn
    const rule: MessageRule | undefined = Object.hasOwn(room.module.messages, msg.type)
      ? room.module.messages[msg.type]
      : undefined
    if (!rule) return fail(conn, 'unknown_type', `Unknown type for ${room.module.kind}`, msg.type)
    if (rule.requires === 'edit' && member.role !== 'edit') {
      return fail(conn, 'forbidden', 'This connection is view-only', msg.type)
    }

    const relay = () => {
      const env = { type: msg.type, data: msg.data, from: member.id }
      if (to === undefined) room.broadcast(env, member.id)
      else if (to === member.id || !room.sendTo(to, env)) {
        fail(conn, 'unknown_member', 'No such member in this room', msg.type)
      }
    }
    if (rule.handle) rule.handle({ room, sender: member, msg: { ...msg, to }, relay })
    else relay()
  }

  const heartbeat = setInterval(() => {
    for (const [ws, conn] of conns) {
      if (!conn.alive) {
        ws.terminate()
        continue
      }
      conn.alive = false
      ws.ping()
    }
  }, opts.heartbeatMs ?? 30_000)
  heartbeat.unref()

  let closing: Promise<void> | null = null
  const close = () =>
    (closing ??= new Promise<void>((resolve) => {
      clearInterval(heartbeat)
      http.close(() => resolve())
      for (const ws of conns.keys()) ws.close(CLOSE.goingAway, 'server shutting down')
      // Sockets that do not finish the close handshake in time are cut.
      const force = setTimeout(() => {
        for (const ws of wss.clients) ws.terminate()
        http.closeAllConnections()
      }, 3000)
      force.unref()
      wss.close()
    }))

  return new Promise((resolve, reject) => {
    http.once('error', reject)
    http.listen(opts.port ?? 0, opts.host, () => {
      http.off('error', reject)
      resolve({
        port: (http.address() as AddressInfo).port,
        stats: () => ({ rooms: rooms.size, sockets: conns.size }),
        close,
      })
    })
  })
}
