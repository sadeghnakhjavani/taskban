import type { PayloadRequest } from 'payload'

import { isAdminUser, isFrontendUser } from '@/access/roles'

export type TemplateRole = 'admin' | 'customer'

/**
 * The template's role checks, by collection: `admin` = a panel admin (`admins`),
 * `customer` = a TaskBan user (`users`, OTP), who is also the shop's customer.
 */
export const checkRole = (
  allRoles: TemplateRole[] = [],
  user?: PayloadRequest['user'] | null,
): boolean =>
  allRoles.some((role) => (role === 'admin' ? isAdminUser(user) : isFrontendUser(user)))
