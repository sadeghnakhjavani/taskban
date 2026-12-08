import type { PayloadRequest } from 'payload'

type AnyUser = PayloadRequest['user'] | null | undefined

/** Panel identity (`admins`: email + password + TOTP). Frontend `users` never match. */
export const isAdminUser = (user: AnyUser): boolean => user?.collection === 'admins'

/** Admins who manage other admins, reset their TOTP and hold recovery codes. */
export const isSuperAdminUser = (user: AnyUser): boolean =>
  isAdminUser(user) && (user as { role?: string }).role === 'super-admin'

/** OTP identity (`users`). */
export const isFrontendUser = (user: AnyUser): boolean => user?.collection === 'users'
