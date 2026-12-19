# Security: access model, checks and fixes

The access rules TaskBan relies on, the review of 2026-12-19, and what was fixed. Read the
checklist before finishing any task that touches the areas below.

## Threat model

A signed-in user, or an anonymous caller, must never read, change, delete or list data of another
user, workspace or project they are not part of, and must never raise their own role
(`workspace_member` → `owner`, `project_member` → `admin`, app user → panel admin).

Every server entry point is reachable with arbitrary input:

- Payload REST `/api/[...slug]` and GraphQL `/api/graphql`: any collection with loose access is
  directly exploitable.
- Next.js server actions (`'use server'` files in `src/app/(app)/`): public POST endpoints that
  accept any arguments.
- Route handlers (`src/app/**/route.ts`), pages that load by URL id, custom endpoints.
- Realtime WebSocket server (`realtime/`) and MCP tools (`src/lib/mcp/`).

## Checklist for every change

1. **Collection access.** Every new collection sets `read`, `create`, `update` and `delete`
   explicitly. Use the helpers in `src/access/taskban/`: `projectScopedRead`, `projectAdminOnly`,
   `sharedRead` / `sharedUpdate`, `ownerOnly`, `mediaRead`. Never `() => true` for user data.
2. **Local API defaults to `overrideAccess: true`.** In server actions, pages and hooks, read and
   write as the user (`overrideAccess: false, user`), or run a user-scoped read and a role check
   first, then write with `overrideAccess: true`. Never act on a client-supplied id without that check.
3. **Related ids from the client.** Check every id that points elsewhere: project, labels,
   assignees, approvers, `dependsOn`, attendees, shares, parent comment, and media. It must belong to
   the same workspace or project, or be visible to the user. Moving a doc to another
   project or workspace needs a role in both.
4. **Field-level locks.** Role, owner, plan, trash, share-token, progress and uploader fields are set
   by the server only (field `access` or a `beforeChange` hook that overwrites from `req.user` /
   `originalDoc`). Never trust `_payload` or request JSON for them.
5. **Media.** Files are private by default (see "Media access" below). Any new field that points at
   `media` must:
   - get `guardMediaRefs` in its collection's `beforeChange`;
   - be counted in `dropUnusedMedia`;
   - be included in `canReadMedia` / `readableMediaIds` if its readers need the file.
6. **Deleting with `overrideAccess: true`** (cleanup hooks, purges) must fail closed: delete only
   what the actor owns or what nothing else references.
7. **Public links** (`/w`, `/mm`, `/m`) use random tokens (≥ 18 bytes) and are view-only on the
   server side, not just in the UI.
8. **Auth.** OTP/TOTP/JWT/session code keeps its issuer and audience checks, session-id lookup,
   refresh-token reuse detection, attempt counters and CSPRNG codes. Admin sessions stay in
   `totpPending` until a TOTP code is entered.
9. **MCP.** Tools run as the caller (`overrideAccess: false`) and within the connection's workspace
   and project scope. Permissions are re-checked on every call. OAuth keeps the redirect URI
   allowlist, mandatory PKCE S256, single-use codes and client binding.
10. **Realtime.** Room join needs a ticket signed with `REALTIME_SECRET`, issued only after an
    access check. View-only roles are enforced per message type on the server.
11. **SSRF** (`link-preview` and any server fetch of a user URL): http(s) only, ports 80/443,
    private ranges blocked at connect time (DNS rebinding included).
12. **XSS.** No `dangerouslySetInnerHTML` on user content. Mind map data is sanitized server-side
    (`sanitizeMindmap`). User URLs go through `safeUrl`.
13. **Verify.** Add an integration test (`tests/int/taskban/`) that tries the cross-tenant case as
    a stranger (another workspace) and as an anonymous caller, not only the happy path.

## Review of 2026-12-19

The whole app was reviewed with a focus on access control. Only the two media findings below were
exploitable.

### Fixed: anyone could list and download every uploaded file (High)

- **Cause:** `src/collections/Media.ts` had `read: () => true`. Payload's REST, GraphQL and file
  route (`/api/media/file/<name>`) all use that rule.
- **Impact:** an anonymous `GET /api/media?pagination=false` listed every attachment, note image,
  avatar and logo in every workspace, with original filenames. `GET /api/media/file/<name>`
  returned the bytes.
- **Fix:** `mediaRead` in `src/access/taskban/mediaAccess.ts` (see "Media access").

### Fixed: any user could delete other tenants' files (High)

- **Cause:**
  - Task and comment `attachments` accepted any media id.
  - `dropUnusedMedia` counted only tasks, comments, user avatars and project avatars, then deleted
    with `overrideAccess: true`.
- **Impact:** attach a victim's workspace logo or note image to your own card, then remove it, and
  the file was permanently deleted. Payload removes the file from disk before the database row,
  so even a failed row delete destroyed the file.
- **Fix:**
  - `guardMediaRefs` rejects files the user cannot see, on tasks (attachments, cover), comments,
    notes, users, projects and workspaces.
  - `dropUnusedMedia` fails closed. It deletes only `private` files with a TaskBan uploader that
    nothing references: tasks, comments, note images, avatars, logos, and mind map JSON URLs.

### Media access (after the fix)

- `media.uploadedBy` and `media.scope` are set by the server (`stampMedia`) and cannot be set
  from the request. Only the admin panel may change `scope`.
- `private`: readable by the uploader and by anyone who can read a task, comment, note or mind map
  using the file. A mind map with an active public link opens its images to anyone.
- `profile`: used as an avatar or logo; readable by any signed-in user. Only your own upload, or a
  file already marked `profile`, may be set as an avatar or logo.
- `public`: anyone; set only from the admin panel.
- Lists show the user's own uploads, profile files and files of readable docs. Anonymous callers
  list nothing.
- Migration `20261219_150000_media_scope` adds the columns and backfills the uploader and the
  `profile` scope from existing references.
- Tests: `tests/int/taskban/mediaAccess.int.spec.ts`.
- nginx blocks `/media/` (`/opt/infrastructure/nginx/conf.d/taskban.conf`), so files are only
  served through the access-checked `/api/media/file/…`.

### Checked and found sound

- **Role model:** workspace and project role helpers, trash guards (`liveOnly`, `guardTrash`).
- **Collection access:** Users, Workspaces, Projects, Tasks, Comments, Labels, Notes, Mindmaps,
  Whiteboards, Meetings, Series, ProjectReminders, Invitations, MCP collections, admin collections.
- **Server actions:** all 16 files. Every `overrideAccess: true` write follows a user-scoped read
  and a role check.
- **Route handlers:** `quick-create`, `next/seed` (admin only, off in production), `preview`
  (needs a secret), `link-preview` (SSRF guard).
- **Public pages:** the `/w`, `/mm` and `/m` tokens.
- **Auth:** OTP/JWT sessions, admin TOTP, MCP OAuth, realtime tickets.
- **XSS:** `dangerouslySetInnerHTML` is used only on trusted content.

### Known trade-offs

- Listing media (and populating media at depth) reads every task, comment and note the user can
  see, once per request (cached on `req.context`).
- Files whose only reference is something `dropUnusedMedia` does not count are not deleted. They
  stay as orphans, which is safe.
