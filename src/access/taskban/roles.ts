import type { PayloadRequest } from 'payload'

/**
 * Role inside one workspace (محیط کار). The `owner` runs it (creates/deletes projects, invites,
 * approves invitations, is admin of every project). A `workspace_member` is only a membership:
 * they see the projects they were added to and nothing else.
 */
export type WorkspaceRole = 'owner' | 'workspace_member'
/** Role inside one project: `admin` runs the project (not create/delete it); members do the work. */
export type ProjectRole = 'admin' | 'project_member'

export const PROJECT_ROLES: readonly ProjectRole[] = ['admin', 'project_member']

type AnyUser = PayloadRequest['user']

/** Panel user = an `admins` doc (email + password + TOTP). */
export const isPanelUser = (user: AnyUser): boolean => Boolean(user && user.collection === 'admins')

/** A TaskBan user (`users`, OTP sign-in) who is active. */
export const isUser = (user: AnyUser): boolean =>
  Boolean(user && user.collection === 'users' && (user as { active?: boolean }).active !== false)

export const userId = (user: AnyUser): number | string | null =>
  isUser(user) ? (user!.id as number | string) : null

/** Free plan (self-registered people): limits in `FREE_PLAN`. */
export const isFreePlan = (user: AnyUser): boolean =>
  isUser(user) && ((user as { plan?: string }).plan ?? 'free') === 'free'

/** Only the owner runs the whole workspace. */
export const isWorkspaceOwner = (role: null | WorkspaceRole | undefined): boolean => role === 'owner'

/** Extract an id from a relationship value (id or populated doc). */
export const relId = (value: unknown): number | string | null => {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') return ((value as { id?: number | string }).id ?? null) as never
  return value as number | string
}

export const sameId = (a: unknown, b: unknown): boolean => {
  const x = relId(a)
  const y = relId(b)
  return x !== null && y !== null && String(x) === String(y)
}
