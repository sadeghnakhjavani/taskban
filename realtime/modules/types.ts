import type { ClientEnvelope, Role } from '../protocol'
import type { Member, Room } from '../room'

/** How the server treats one client frame type of a room kind. */
export type MessageRule = {
  /**
   * Role needed to send it. `edit` marks a mutating type: a `view` socket gets a
   * `forbidden` error and the frame is dropped. Default `view` (anyone in the room).
   */
  requires?: Role
  /**
   * Custom handling. Omit it for the default: relay to everyone else in the room,
   * or only to `to` when the frame names a member.
   */
  handle?: (ctx: MessageContext) => void
}

export type MessageContext = {
  room: Room
  sender: Member
  msg: ClientEnvelope
  /** The default relay (respects `to`). */
  relay: () => void
}

/**
 * A room kind, keyed by the room prefix (`wb` for `wb:42`). Modules stay stateless where
 * they can: the server never touches the database, and state lives in the clients.
 */
export type RoomModule = {
  kind: string
  messages: Record<string, MessageRule>
  onJoin?: (room: Room, member: Member) => void
  onLeave?: (room: Room, member: Member) => void
}
