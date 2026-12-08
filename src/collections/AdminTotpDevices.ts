import type { CollectionConfig } from 'payload'

import { isAdminUser, isSuperAdminUser } from '@/access/roles'

/**
 * Authenticator apps an admin has linked (two-step sign-in). Written only by the TOTP endpoints
 * (`src/endpoints/adminTotp.ts`, `overrideAccess`); the secret and last used step never leave the
 * server. An admin reads their own devices, a super-admin everyone's.
 */
export const AdminTotpDevices: CollectionConfig = {
  slug: 'admin-totp-devices',
  access: {
    create: () => false,
    delete: () => false,
    read: ({ req: { user } }) => {
      if (isSuperAdminUser(user)) return true
      return isAdminUser(user) && user?.id ? { admin: { equals: user.id } } : false
    },
    update: () => false,
  },
  admin: { group: 'Settings', hidden: true },
  fields: [
    { name: 'admin', type: 'relationship', index: true, relationTo: 'admins', required: true },
    { name: 'name', type: 'text', maxLength: 60, required: true },
    // Encrypted with TOTP_ENC_KEY (`src/lib/auth/totp/secret.ts`).
    { name: 'secret', type: 'text', hidden: true, required: true },
    // A device becomes active once one of its codes is entered; inactive ones expire after 15 minutes.
    { name: 'active', type: 'checkbox', defaultValue: false },
    // Last accepted 30 s step: a code is never accepted twice.
    { name: 'lastStep', type: 'number', hidden: true },
    { name: 'lastUsedAt', type: 'date' },
  ],
  labels: {
    plural: { en: 'Authenticator apps', fa: 'اپ‌های احراز هویت' },
    singular: { en: 'Authenticator app', fa: 'اپ احراز هویت' },
  },
}
