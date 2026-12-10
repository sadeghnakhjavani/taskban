// @vitest-environment node
import { SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { startRealtimeServer, type RealtimeServer } from '../../realtime/server'
import type { ServerEnvelope, TicketClaims } from '../../realtime/protocol'

const SECRET = 'test-realtime-secret-0123456789abcdef'
let server: RealtimeServer
let url: string

beforeAll(async () => {
  server = await startRealtimeServer({ secret: SECRET, port: 0, host: '127.0.0.1' })
  url = `ws://127.0.0.1:${server.port}`
})
afterAll(() => server.close())

async function ticket(claims: Partial<TicketClaims> & { room: string }, secret = SECRET, ttl = '60s') {
  return new SignJWT({ name: 'Tester', avatar: null, role: 'edit', ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub ?? `u${Math.random().toString(36).slice(2)}`)
    .setIssuedAt()
    .setExpirationTime(ttl)
    .sign(new TextEncoder().encode(secret))
}

type Client = {
  ws: WebSocket
  id: string
  next: (type: string, timeout?: number) => Promise<ServerEnvelope>
  none: (type: string, ms?: number) => Promise<void>
  send: (env: object) => void
}

/** Connects and waits for `welcome`; queues every later frame by type. */
function connect(token: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${url}?ticket=${encodeURIComponent(token)}`)
    const inbox: ServerEnvelope[] = []
    const waiters: { type: string; fn: (e: ServerEnvelope) => void }[] = []
    ws.on('message', (raw) => {
      const env = JSON.parse(raw.toString()) as ServerEnvelope
      const i = waiters.findIndex((w) => w.type === env.type)
      if (i >= 0) waiters.splice(i, 1)[0]!.fn(env)
      else inbox.push(env)
      if (env.type === 'welcome') {
        const self = (env.data as { self: { id: string } }).self
        resolve({
          ws,
          id: self.id,
          send: (e) => ws.send(JSON.stringify(e)),
          next: (type, timeout = 2000) =>
            new Promise((res, rej) => {
              const j = inbox.findIndex((e) => e.type === type)
              if (j >= 0) return res(inbox.splice(j, 1)[0]!)
              const t = setTimeout(() => rej(new Error(`timeout waiting for ${type}`)), timeout)
              waiters.push({ type, fn: (e) => (clearTimeout(t), res(e)) })
            }),
          none: (type, ms = 200) =>
            new Promise((res, rej) => {
              setTimeout(() => {
                if (inbox.some((e) => e.type === type)) rej(new Error(`unexpected ${type}`))
                else res()
              }, ms)
            }),
        })
      }
    })
    ws.on('close', (code) => reject(Object.assign(new Error(`closed ${code}`), { code })))
    ws.on('error', reject)
  })
}

function closeCode(token: string): Promise<number> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${url}?ticket=${encodeURIComponent(token)}`)
    ws.on('close', (code) => resolve(code))
    ws.on('error', () => {})
  })
}

describe('realtime server', () => {
  it('rejects bad, expired, missing and wrong-key tickets with 4401', async () => {
    expect(await closeCode('not-a-jwt')).toBe(4401)
    expect(await closeCode('')).toBe(4401)
    expect(await closeCode(await ticket({ room: 'wb:1' }, 'another-secret-xxxxxxxxxxxxxxxx'))).toBe(4401)
    const expired = await new SignJWT({ name: 'x', avatar: null, role: 'edit', room: 'wb:1' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u1')
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(SECRET))
    expect(await closeCode(expired)).toBe(4401)
  })

  it('rejects an unknown room kind with 4404', async () => {
    expect(await closeCode(await ticket({ room: 'nope:1' }))).toBe(4404)
  })

  it('relays scene:update between two edit clients', async () => {
    const a = await connect(await ticket({ room: 'wb:relay', sub: 'alice' }))
    const b = await connect(await ticket({ room: 'wb:relay', sub: 'bob' }))
    a.send({ type: 'scene:update', data: { elements: [{ id: 'e1', version: 2 }] } })
    const got = await b.next('scene:update')
    expect(got).toEqual({ type: 'scene:update', data: { elements: [{ id: 'e1', version: 2 }] }, from: a.id })
    await a.none('scene:update') // not echoed to the sender
    b.send({ type: 'scene:update', data: { n: 2 } })
    expect((await a.next('scene:update')).from).toBe(b.id)
    a.ws.close()
    b.ws.close()
  })

  it('lets a view client receive scene:update but not send it', async () => {
    const editor = await connect(await ticket({ room: 'wb:view', sub: 'ed' }))
    const viewer = await connect(await ticket({ room: 'wb:view', sub: 'anon:v', role: 'view' }))

    editor.send({ type: 'scene:update', data: { v: 1 } })
    expect((await viewer.next('scene:update')).data).toEqual({ v: 1 })

    viewer.send({ type: 'scene:update', data: { evil: true } })
    const err = await viewer.next('error')
    expect(err.data).toMatchObject({ code: 'forbidden', ref: 'scene:update' })
    await editor.none('scene:update')

    viewer.send({ type: 'scene:sync', data: {} })
    expect((await viewer.next('error')).data).toMatchObject({ code: 'forbidden', ref: 'scene:sync' })

    // Non-mutating types still flow from viewers.
    viewer.send({ type: 'pointer', data: { x: 1, y: 2 } })
    expect((await editor.next('pointer')).from).toBe(viewer.id)
    editor.ws.close()
    viewer.ws.close()
  })

  it('delivers scene:sync only to the `to` member', async () => {
    const a = await connect(await ticket({ room: 'wb:sync', sub: 'a' }))
    const b = await connect(await ticket({ room: 'wb:sync', sub: 'b' }))
    const c = await connect(await ticket({ room: 'wb:sync', sub: 'c', role: 'view' }))
    c.send({ type: 'scene:request' })
    await a.next('scene:request')
    await b.next('scene:request')
    a.send({ type: 'scene:sync', to: c.id, data: { elements: [] } })
    expect((await c.next('scene:sync')).from).toBe(a.id)
    await b.none('scene:sync')
    for (const x of [a, b, c]) x.ws.close()
  })

  it('broadcasts presence with stable colours on join and leave', async () => {
    const a = await connect(await ticket({ room: 'wb:presence', sub: 'pa', name: 'Ali' }))
    const b = await connect(await ticket({ room: 'wb:presence', sub: 'pb', name: 'Sara', role: 'view' }))

    const joined = (await a.next('presence')).data as { members: { id: string; name: string; color: string; role: string }[] }
    expect(joined.members.map((m) => m.name).sort()).toEqual(['Ali', 'Sara'])
    expect(joined.members.find((m) => m.id === b.id)).toMatchObject({ role: 'view' })
    expect(joined.members.every((m) => /^#[0-9a-f]{6}$/.test(m.color))).toBe(true)

    // Same user in a second tab is a second member with the same colour.
    const a2 = await connect(await ticket({ room: 'wb:presence', sub: 'pa', name: 'Ali' }))
    const three = (await b.next('presence')).data as typeof joined
    expect(three.members).toHaveLength(3)
    const alis = three.members.filter((m) => m.name === 'Ali')
    expect(alis).toHaveLength(2)
    expect(alis[0]!.color).toBe(alis[1]!.color)
    expect(((await a.next('presence')).data as typeof joined).members).toHaveLength(3)

    b.ws.close()
    const left = (await a.next('presence')).data as typeof joined
    expect(left.members.map((m) => m.id).sort()).toEqual([a.id, a2.id].sort())
    a.ws.close()
    a2.ws.close()
  })

  it('answers ping and rejects unknown types', async () => {
    const a = await connect(await ticket({ room: 'wb:ping' }))
    a.send({ type: 'ping', data: 7 })
    expect((await a.next('pong')).data).toBe(7)
    a.send({ type: 'chat:send', data: {} })
    expect((await a.next('error')).data).toMatchObject({ code: 'unknown_type' })
    a.ws.close()
  })
})
