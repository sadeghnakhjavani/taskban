# TaskBan realtime server

A small standalone WebSocket server (Node + [`ws`](https://github.com/websockets/ws)) that runs
next to Next.js. It powers the live whiteboard today and is built so other features (a
messenger/chat module next) plug into it as **room kinds** without touching the core.

```
browser ──(wss /ws?ticket=…)──► nginx ──► realtime (127.0.0.1:3001)
   │                                         ▲  verifies ticket (REALTIME_SECRET)
   └──(server action realtimeTicket)──► Next.js ┘  signs it with the same secret
```

```bash
pnpm dev:realtime     # tsx watch
pnpm start:realtime   # production
```

Env: `REALTIME_SECRET` (required), `REALTIME_PORT` (3001), `REALTIME_HOST` (127.0.0.1),
`REALTIME_DEBUG=1` (log joins/leaves). Browsers use `NEXT_PUBLIC_REALTIME_URL`.
`GET /health` returns `{ ok, rooms, sockets }`.

## Design

- **No database, no sessions.** The Next.js app decides who may join what and hands the
  browser a ticket; the realtime server only checks its signature. Persistence (saving the
  board, storing chat messages) stays in the app.
- **Tickets.** HS256 JWT signed with `REALTIME_SECRET`, valid 60 s, claims:
  `sub` (user id or `anon:<random>`), `name`, `avatar` (url|null), `room` (`<kind>:<id>`,
  e.g. `wb:42`), `role` (`edit`|`view`). The client connects to
  `NEXT_PUBLIC_REALTIME_URL?ticket=<jwt>`. The ticket is only checked at connect time, so
  a reconnect needs a fresh one. Bad/expired ticket → close **4401**; unknown room kind →
  **4404**. (Browsers cannot read HTTP statuses of failed upgrades, so the server accepts
  the upgrade and closes with the code.)
- **One socket = one room = one member.** Each connection gets a random member `id`; a user
  with two tabs is two members with the same `userId` and the same colour (hashed from
  `sub`).
- **Envelopes.** Every frame is JSON `{ type, data, to? }`. Relayed frames arrive as
  `{ type, data, from }`. `to` (a member id) targets one member instead of the room; it is
  read from the envelope, or from `data.to` as a fallback.

### Core frames (every room kind)

| type | direction | data |
|---|---|---|
| `welcome` | server → new socket | `{ self: Member, members: Member[] }` |
| `presence` | server → room, on every join/leave | `{ members: Member[] }` |
| `ping` / `pong` | client → server → client | echoed |
| `error` | server → client | `{ code, message, ref? }`, codes: `bad_json`, `bad_envelope`, `unknown_type`, `forbidden`, `rate_limited`, `unknown_member` |

`Member` = `{ id, userId, name, avatar, role, color }`.

### Whiteboard (`wb:<id>`)

| type | who may send | goes to |
|---|---|---|
| `scene:update` | edit | everyone else |
| `scene:sync` | edit | `to`, or everyone else |
| `scene:request` | anyone | `to`, or everyone else |
| `pointer` | anyone | everyone else / `to` |
| `follow` | anyone | everyone else / `to` |

A joiner sends `scene:request` (optionally `to` one editor); an editor answers with
`scene:sync` `to` the joiner. A view socket sending `scene:update`/`scene:sync` gets
`error { code: 'forbidden' }` and nothing is relayed.

### Limits

- **Max frame** 2 MB (`maxPayload`); bigger frames close the socket with 1009.
- **Rate limit per socket**: token buckets for frames (burst 200, 100/s) and bytes
  (burst 8 MB, 4 MB/s). Over the limit, frames are dropped and an `error rate_limited`
  is sent at most once a second; a socket that keeps flooding (≈300 drops) is closed
  with **4429**.
- **Heartbeat** every 30 s: protocol-level ping; a socket that missed the previous pong is
  terminated (its member leaves and `presence` is broadcast).
- **Graceful shutdown** on SIGINT/SIGTERM: stop accepting, close every socket with 1001,
  force-terminate after 3 s. Clients should reconnect with a fresh ticket and back-off.

## Adding a room kind (e.g. `chat`)

1. Create `realtime/modules/chat.ts`:

   ```ts
   import type { RoomModule } from './types'

   export const chat: RoomModule = {
     kind: 'chat', // rooms are `chat:<conversationId>`
     messages: {
       // Relayed to the room as-is. The sender saves through the app (server action) first,
       // then announces it here, so the relay stays stateless.
       'message:new': { requires: 'edit' },
       typing: {},
       read: {},
       // Custom handling when the default relay is not enough:
       'message:edit': {
         requires: 'edit',
         handle: ({ msg, relay }) => {
           if (typeof (msg.data as { id?: unknown })?.id !== 'number') return
           relay()
         },
       },
     },
     onJoin: (room, member) => {},  // optional
     onLeave: (room, member) => {}, // optional
   }
   ```

2. Register it in `realtime/index.ts`: `modules: [whiteboard, chat]`.
3. In the app, issue tickets with `room: 'chat:<id>'` and a `role` from your access rules.
4. Add tests next to `tests/int/realtime.int.spec.ts`.

`requires: 'edit'` is the generic "mutating" flag; anything else is allowed for every role.
Frame types are `[A-Za-z][\w:.-]{0,63}`; types not listed in `messages` get
`error unknown_type`.

## nginx

```nginx
# inside the TaskBan server { } block
location /ws {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 120s;   # > heartbeat interval (30 s)
    proxy_send_timeout 120s;
    proxy_buffering off;
    client_max_body_size 3m;
}
```

Then set `NEXT_PUBLIC_REALTIME_URL=wss://<domain>/ws` (it is baked into the client bundle at
build time) and run the server under your process manager, e.g.
`pm2 start "pnpm start:realtime" --name taskban-realtime`. The server ignores the path, so
`/ws` needs no rewrite.

## Scaling out (later): Redis pub/sub

Today rooms live in one process's memory, so all members of a room must reach the same
instance. One instance handles thousands of sockets, which is plenty for now. To run
several instances (or zero-downtime deploys with overlap):

- Publish every outgoing room frame to a Redis channel `rt:<room>` (with an instance id),
  and have each instance subscribe to the channels of rooms it has local members in,
  delivering to its local sockets and skipping its own echoes.
- Presence becomes a Redis hash per room (`rt:presence:<room>` → member JSON), with TTL'd
  entries refreshed by the heartbeat, so members on crashed instances expire.
- `to` delivery: publish with the target id; only the instance holding it delivers.

The seam for this is `Room.broadcast` / `Room.sendTo` in `room.ts`: swap them for a
transport that publishes, and keep the modules unchanged. Alternatively, pin rooms to
instances with consistent hashing on the room name in nginx (`hash $arg_room consistent`),
which needs the room in the URL as well as the ticket.
