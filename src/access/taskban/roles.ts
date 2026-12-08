import type { PayloadRequest } from 'payload'

/** `guest` = free plan: registered alone, sees only projects they were invited to. */
export type OrgRole = 'owner' | 'admin' | 'member' | 'guest'
export type ProjectRole = 'admin' | 'member' | 'viewer'

type AnyUser = PayloadRequest['user']

/** Panel user = an `admins` doc (email + password + TOTP). */
export const isPanelUser = (user: AnyUser): boolean => Boolean(user && user.collection === 'admins')

/** A TaskBan user (`users`, OTP sign-in) who is active. */
export const isUser = (user: AnyUser): boolean =>
  Boolean(user && user.collection === 'users' && (user as { active?: boolean }).active !== false)

export const userId = (user: AnyUser): number | string | null =>
  isUser(user) ? (user!.id as number | string) : null

export const orgRole = (user: AnyUser): OrgRole | null =>
  isUser(user) ? (((user as { orgRole?: OrgRole }).orgRole ?? 'member') as OrgRole) : null

/** Org owner/admin (users), or a panel admin. */
export const isOrgAdmin = (user: AnyUser): boolean => {
  if (isPanelUser(user)) return true
  const role = orgRole(user)
  return role === 'owner' || role === 'admin'
}

/** Org staff (owner/admin/member): not a free-plan `guest`. */
export const isOrgMember = (user: AnyUser): boolean => {
  const role = orgRole(user)
  return role !== null && role !== 'guest'
}

export const isOrgOwner = (user: AnyUser): boolean =>
  isPanelUser(user) || orgRole(user) === 'owner'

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
