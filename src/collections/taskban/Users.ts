import { APIError, type CollectionConfig, type Endpoint, type FieldHook } from 'payload'

import { coMemberIds } from '@/access/taskban/projectAccess'
import { isOrgAdmin, isOrgMember, isOrgOwner, isPanelUser, isUser, userId } from '@/access/taskban/roles'
import { firstUserIsOwner } from '@/hooks/taskban/firstUserIsOwner'
import { userOtpStrategy } from '@/lib/auth/userSession'
import { normalizeIranMobile } from '@/lib/mobile/normalize'

const normalizeMobileHook: FieldHook = ({ value }) => (value ? (normalizeIranMobile(value) ?? value) : value)

/** POST /api/users/transfer-ownership  { to: memberId } — only the current owner (or a panel admin). */
const transferOwnership: Endpoint = {
  path: '/transfer-ownership',
  method: 'post',
  handler: async (req) => {
    if (!isOrgOwner(req.user)) throw new APIError('Forbidden', 403)
    const body = req.json ? await req.json() : {}
    const to = body?.to
    if (!to) throw new APIError('`to` is required', 400)

    const target = await req.payload.findByID({
      collection: 'users',
      id: to,
      overrideAccess: true,
      req,
    })
    if (!target || target.active === false || target.kind === 'bot' || target.orgRole === 'guest') {
      throw new APIError('Target must be an active human member', 400)
    }

    const { docs: owners } = await req.payload.find({
      collection: 'users',
      where: { orgRole: { equals: 'owner' } },
      overrideAccess: true,
      pagination: false,
      depth: 0,
      req,
    })
    const context = { ownershipTransfer: true }
    for (const owner of owners) {
      if (String(owner.id) === String(target.id)) continue
      await req.payload.update({
        collection: 'users',
        id: owner.id,
        data: { orgRole: 'admin' },
        overrideAccess: true,
        context,
        req,
      })
    }
    await req.payload.update({
      collection: 'users',
      id: target.id,
      data: { orgRole: 'owner' },
      overrideAccess: true,
      context,
      req,
    })
    return Response.json({ ok: true, owner: target.id })
  },
}

/**
 * TaskBan users (the organization's people), as Shopedia's `users`: mobile + one-time code only
 * (`/api/auth/otp/*`, `userOtpStrategy`), no password, never the admin panel. Anyone may register
 * with a first code: they start as a free-plan `guest` and see only projects they are invited to
 * (`POST /api/projects/:id/invite`). Org owners/admins create staff accounts directly.
 * Also the e-commerce plugin's customers collection (the template shop stays for now).
 */
export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    group: 'TaskBan',
    useAsTitle: 'name',
    defaultColumns: ['name', 'mobile', 'orgRole', 'kind', 'active', 'lastLoginAt'],
  },
  auth: {
    disableLocalStrategy: true,
    strategies: [userOtpStrategy],
  },
  access: {
    // Users never use the admin panel (admin.user is `admins`).
    admin: () => false,
    // Org owners/admins see everyone (to manage them). Staff see staff plus people they share a
    // project with; a guest sees only the latter. Self-registered strangers stay invisible.
    read: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      if (!isUser(req.user)) return false
      const together = { id: { in: await coMemberIds(req) } }
      return isOrgMember(req.user) ? { or: [{ orgRole: { not_equals: 'guest' } }, together] } : together
    },
    create: ({ req: { user } }) => isOrgAdmin(user),
    update: ({ req: { user } }) => {
      if (isOrgAdmin(user)) return true
      const id = userId(user)
      return id ? { id: { equals: id } } : false
    },
    delete: ({ req: { user } }) => isOrgAdmin(user),
    unlock: ({ req: { user } }) => isPanelUser(user),
  },
  endpoints: [transferOwnership],
  hooks: {
    beforeChange: [firstUserIsOwner],
    beforeDelete: [
      async ({ id, req }) => {
        const doc = await req.payload.findByID({
          collection: 'users',
          id,
          overrideAccess: true,
          depth: 0,
          req,
        })
        if (doc?.orgRole === 'owner') {
          throw new APIError('Transfer ownership before deleting the owner.', 403)
        }
      },
    ],
  },
  fields: [
    {
      name: 'mobile',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      hooks: { beforeValidate: [normalizeMobileHook] },
      validate: (value: unknown) =>
        (typeof value === 'string' && normalizeIranMobile(value) === value) ||
        'شماره موبایل معتبر نیست.',
      access: {
        // The sign-in identity: only org admins change it.
        update: ({ req: { user } }) => isOrgAdmin(user),
      },
      admin: {
        description: { en: 'Canonical format: +989121234567', fa: 'فرمت استاندارد: +989121234567' },
        position: 'sidebar',
      },
    },
    // Optional: self-registered people add it after their first sign-in.
    { name: 'name', type: 'text', maxLength: 100 },
    {
      name: 'email',
      type: 'email',
      admin: { description: { en: 'Optional; not used to sign in.', fa: 'اختیاری؛ برای ورود استفاده نمی‌شود.' } },
    },
    { name: 'avatar', type: 'upload', relationTo: 'media' },
    { name: 'birthDate', type: 'date', admin: { date: { pickerAppearance: 'dayOnly' } } },
    {
      // Projects this person pinned to the top of their project list (personal, not shared).
      name: 'pinnedProjects',
      type: 'relationship',
      relationTo: 'projects',
      hasMany: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'locale',
      type: 'select',
      defaultValue: 'fa',
      options: [
        { label: 'فارسی', value: 'fa' },
        { label: 'English', value: 'en' },
      ],
    },
    {
      name: 'orgRole',
      type: 'select',
      required: true,
      defaultValue: 'member',
      options: [
        { label: 'Owner', value: 'owner' },
        { label: 'Admin', value: 'admin' },
        { label: 'Member', value: 'member' },
        { label: 'Guest (free plan)', value: 'guest' },
      ],
      access: {
        create: ({ req: { user } }) => isOrgAdmin(user),
        update: ({ req: { user } }) => isOrgAdmin(user),
      },
    },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'human',
      options: [
        { label: 'Human', value: 'human' },
        { label: 'Bot', value: 'bot' },
      ],
      admin: { description: 'Bots (MCP agents) never sign in with a code.' },
      access: {
        create: ({ req: { user } }) => isOrgAdmin(user),
        update: ({ req: { user } }) => isOrgAdmin(user),
      },
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      admin: { description: 'Off: no new code and every session stops working.' },
      access: {
        create: ({ req: { user } }) => isOrgAdmin(user),
        update: ({ req: { user } }) => isOrgAdmin(user),
      },
    },
    {
      name: 'lastLoginAt',
      type: 'date',
      access: { create: () => false, update: () => false },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'sessions',
      type: 'array',
      access: {
        create: () => false,
        read: ({ req }) => isPanelUser(req.user),
        update: () => false,
      },
      admin: { readOnly: true },
      fields: [
        { name: 'id', type: 'text', required: true },
        { name: 'createdAt', type: 'date', required: true },
        { name: 'expiresAt', type: 'date', required: true },
        // Mobile app sessions only: hashes of the rotating refresh token.
        { name: 'refreshHash', type: 'text', admin: { hidden: true } },
        { name: 'previousRefreshHash', type: 'text', admin: { hidden: true } },
        { name: 'rotatedAt', type: 'date', admin: { hidden: true } },
      ],
    },
    // Template shop (e-commerce plugin customers).
    {
      name: 'orders',
      type: 'join',
      collection: 'orders',
      on: 'customer',
      admin: { allowCreate: false, defaultColumns: ['id', 'createdAt', 'total', 'currency', 'items'] },
    },
    {
      name: 'cart',
      type: 'join',
      collection: 'carts',
      on: 'customer',
      admin: { allowCreate: false, defaultColumns: ['id', 'createdAt', 'total', 'currency', 'items'] },
    },
    {
      name: 'addresses',
      type: 'join',
      collection: 'addresses',
      on: 'customer',
      admin: { allowCreate: false, defaultColumns: ['id'] },
    },
  ],
}
