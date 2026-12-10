import type { WebSocket } from 'ws'
import type { MemberInfo, ServerEnvelope } from './protocol'
import type { RoomModule } from './modules/types'

export type Member = MemberInfo & { socket: WebSocket }

export function send(socket: WebSocket, env: ServerEnvelope) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(env))
}

export class Room {
  readonly members = new Map<string, Member>()

  constructor(
    readonly name: string,
    readonly module: RoomModule,
  ) {}

  list(): MemberInfo[] {
    return [...this.members.values()].map(({ socket: _socket, ...info }) => info)
  }

  /** Send to every member, optionally skipping one. Serializes once. */
  broadcast(env: ServerEnvelope, exceptId?: string) {
    const raw = JSON.stringify(env)
    for (const m of this.members.values()) {
      if (m.id !== exceptId && m.socket.readyState === m.socket.OPEN) m.socket.send(raw)
    }
  }

  sendTo(memberId: string, env: ServerEnvelope): boolean {
    const m = this.members.get(memberId)
    if (!m) return false
    send(m.socket, env)
    return true
  }
}

/** Colours readable on light and dark canvases; picked by hashing the user id. */
const PALETTE = [
  '#e03131', '#2f9e44', '#1971c2', '#f08c00', '#9c36b5',
  '#0c8599', '#e8590c', '#5f3dc4', '#c2255c', '#087f5b',
]

export function colorFor(userId: string): string {
  let h = 2166136261
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return PALETTE[(h >>> 0) % PALETTE.length]!
}
