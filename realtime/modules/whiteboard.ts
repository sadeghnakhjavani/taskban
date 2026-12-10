import type { RoomModule } from './types'

/**
 * `wb:<id>` rooms: live Excalidraw collaboration. A pure relay; the board is saved by the
 * Next.js app, and new joiners catch up from a peer (`scene:request` → `scene:sync`).
 *
 * - `scene:update`  edit → others   changed elements (Excalidraw reconciles by version)
 * - `scene:sync`    edit → `to`/all full scene for a joiner that asked
 * - `scene:request` any  → `to`/all ask a peer for a `scene:sync`
 * - `pointer`       any  → others   cursor / selection / tool
 * - `board:color`   edit → others   new canvas background
 * - `follow`        any  → `to`/all start or stop following a member's viewport
 */
export const whiteboard: RoomModule = {
  kind: 'wb',
  messages: {
    'scene:update': { requires: 'edit' },
    'scene:sync': { requires: 'edit' },
    'scene:request': {},
    pointer: {},
    'board:color': { requires: 'edit' },
    follow: {},
  },
}
