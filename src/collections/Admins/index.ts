import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionConfig,
  FieldAccess,
} from 'payload'

import { isAdminUser, isSuperAdminUser } from '@/access/roles'
import { adminTotpEndpoints, limitLoginByIp } from '@/endpoints/adminTotp'
import {
  ENROLL_WINDOW_MS,
  holdSession,
  refuseWithoutDevice,
  saveAdminRow,
} from '@/lib/auth/totp/session'

export const ADMIN_ROLES = ['super-admin', 'admin'] as const

const superAdminOnlyField: FieldAccess = ({ req }) => isSuperAdminUser(req.user)

/** The very first admin (the admin "create first user" screen) is a super-admin. */
const ensureFirstAdminIsSuperAdmin: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create') return data
  const { totalDocs } = await req.payload.count({ collection: 'admins', overrideAccess: true, req })
  if (totalDocs === 0) return { ...data, role: 'super-admin' }
  return data
}

/** A new admin has 24 hours to link an authenticator app at their first sign-in. */
const openEnrollWindow: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  if (operation === 'create')
    await saveAdminRow(
      req.payload,
      doc.id,
      { totpEnrollUntil: new Date(Date.now() + ENROLL_WINDOW_MS).toISOString() },
      req,
    )
  return doc
}

const limitLogins: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation === 'login') await limitLoginByIp(req.headers)
  return args
}

/**
 * Admin-panel identities (developers/operators), as Shopedia's `admins`: email + password, then a
 * 6-digit code from an authenticator app (TOTP, `src/lib/auth/totp`). This is `admin.user`, so
 * TaskBan `users` (OTP) can never sign in to the panel.
 */
export const Admins: CollectionConfig = {
  slug: 'admins',
  access: {
    admin: ({ req }) => isAdminUser(req.user),
    create: ({ req }) => isSuperAdminUser(req.user),
    delete: ({ req }) => isSuperAdminUser(req.user),
    read: ({ req }) => isAdminUser(req.user),
    unlock: ({ req }) => isSuperAdminUser(req.user),
    update: ({ req }) => {
      if (isSuperAdminUser(req.user)) return true
      if (isAdminUser(req.user) && req.user?.id) return { id: { equals: req.user.id } }
      return false
    },
  },
  admin: {
    defaultColumns: ['name', 'email', 'role', 'totpActive'],
    group: 'Settings',
    useAsTitle: 'email',
  },
  auth: {
    cookies: { sameSite: 'Lax', secure: process.env.NODE_ENV === 'production' },
    lockTime: 15 * 60 * 1000,
    maxLoginAttempts: 5,
    tokenExpiration: 8 * 60 * 60,
  },
  endpoints: adminTotpEndpoints,
  fields: [
    { name: 'name', type: 'text' },
    {
      name: 'role',
      type: 'select',
      access: { create: superAdminOnlyField, update: superAdminOnlyField },
      admin: {
        description: {
          en: 'Super admin: manages admins, resets their two-step sign-in and holds recovery codes.',
          fa: 'مدیر ارشد: مدیریت ادمین‌ها، ریست ورود دومرحله‌ای آن‌ها و داشتن کدهای بازیابی.',
        },
        position: 'sidebar',
      },
      defaultValue: 'admin',
      options: [
        { label: { en: 'Super admin', fa: 'مدیر ارشد' }, value: 'super-admin' },
        { label: { en: 'Admin', fa: 'ادمین' }, value: 'admin' },
      ],
      required: true,
    },
    // Two-step sign-in. Only the TOTP endpoints write these (`overrideAccess`).
    {
      name: 'totpActive',
      type: 'checkbox',
      access: { create: () => false, update: () => false },
      admin: {
        description: {
          en: 'On once the admin has linked an authenticator app. Sign-in needs the password, then a 6-digit code from the app.',
          fa: 'وقتی روشن می‌شود که ادمین یک اپ احراز هویت (مثل Google Authenticator) وصل کرده باشد. ورود: رمز، بعد کد ۶ رقمی اپ.',
        },
        position: 'sidebar',
        readOnly: true,
      },
      defaultValue: false,
      label: { en: 'Two-step sign-in', fa: 'ورود دومرحله‌ای' },
    },
    {
      name: 'totpEnrollUntil',
      type: 'date',
      access: { create: () => false, update: () => false },
      admin: {
        condition: (data) => Boolean(data?.totpEnrollUntil) && !data?.totpActive,
        date: { pickerAppearance: 'dayAndTime' },
        description: {
          en: 'Until then this admin may sign in with the password alone to link an app. Set for 24 hours when the admin is created or reset. Empty: no app, no sign-in.',
          fa: 'تا این زمان، این ادمین می‌تواند فقط با رمز وارد شود و اپ را وصل کند. هنگام ساخت ادمین یا ریست، ۲۴ ساعت تنظیم می‌شود. خالی: بدون اپ امکان ورود نیست.',
        },
        position: 'sidebar',
        readOnly: true,
      },
      label: { en: 'Link an app before', fa: 'مهلت وصل کردن اپ' },
    },
    // Sessions waiting for their code (moved out of `sessions` by `holdSession`).
    {
      name: 'totpPending',
      type: 'array',
      fields: [
        { name: 'sid', type: 'text', required: true },
        { name: 'expiresAt', type: 'date', required: true },
      ],
      access: { create: () => false, update: () => false },
      hidden: true,
    },
    // Super-admins only: SHA-256 of the unused recovery codes.
    {
      name: 'totpRecovery',
      type: 'json',
      access: { create: () => false, update: () => false },
      hidden: true,
    },
    {
      name: 'totpDevices',
      type: 'ui',
      admin: {
        components: { Field: '@/components/admin/TotpDevices#TotpDevices' },
        disableListColumn: true,
      },
      label: { en: 'Authenticator apps', fa: 'اپ‌های احراز هویت' },
    },
  ],
  hooks: {
    // Two-step sign-in (`src/lib/auth/totp/session.ts`).
    afterLogin: [holdSession],
    beforeLogin: [refuseWithoutDevice],
    beforeOperation: [limitLogins],
    afterChange: [openEnrollWindow],
    beforeChange: [ensureFirstAdminIsSuperAdmin],
    beforeDelete: [
      async ({ id, req }) => {
        await req.payload.delete({
          collection: 'admin-totp-devices',
          overrideAccess: true,
          req,
          where: { admin: { equals: id } },
        })
      },
    ],
  },
}
