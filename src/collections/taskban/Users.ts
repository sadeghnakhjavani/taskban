import { APIError, type CollectionAfterChangeHook, type CollectionConfig, type FieldHook } from 'payload'

import { guardMediaRefs, mediaFields } from '@/access/taskban/mediaAccess'

import { colleagueIds } from '@/access/taskban/projectAccess'
import { isPanelUser, isUser, relId, userId } from '@/access/taskban/roles'
import { roleInWorkspace } from '@/access/taskban/workspaceAccess'
import { userOtpStrategy } from '@/lib/auth/userSession'
import { normalizeIranMobile } from '@/lib/mobile/normalize'

const normalizeMobileHook: FieldHook = ({ value }) => (value ? (normalizeIranMobile(value) ?? value) : value)

const WORKSPACE_NAME = { en: 'My workspace', fa: 'میز کار من' } as const

/**
 * Every person gets a workspace of their own on sign-up (free plan: one project in it), and it
 * becomes their active workspace. Bots and seeded staff (`skipPersonalWorkspace`) don't.
 */
const personalWorkspace: CollectionAfterChangeHook = async ({ context, doc, operation, req }) => {
  if (operation !== 'create' || doc.kind === 'bot' || context?.skipPersonalWorkspace) return doc
  const ws = await req.payload.create({
    collection: 'workspaces',
    data: { members: [], name: WORKSPACE_NAME[doc.locale === 'en' ? 'en' : 'fa'], owner: doc.id },
    overrideAccess: true,
    context: { personalWorkspace: true },
    req,
  })
  return req.payload.update({
    collection: 'users',
    id: doc.id,
    data: { activeWorkspace: ws.id },
    overrideAccess: true,
    context: { skipActivity: true },
    req,
  })
}

/** The active workspace must be one the person belongs to. */
const activeWorkspaceIsOwn: FieldHook = async ({ originalDoc, req, value }) => {
  const id = relId(value)
  if (id === null || !req.user || isPanelUser(req.user)) return value
  if (String(id) === String(relId(originalDoc?.activeWorkspace))) return value
  const ws = await req.payload
    .findByID({ collection: 'workspaces', id, depth: 0, overrideAccess: true, req, select: { members: true, owner: true } })
    .catch(() => null)
  if (!ws || !roleInWorkspace(ws, originalDoc?.id)) throw new APIError('Not a member of this workspace.', 403)
  return value
}

/**
 * TaskBan users, as Shopedia's `users`: mobile + one-time code only (`/api/auth/otp/*`,
 * `userOtpStrategy`), no password, never the admin panel. Anyone may register with a first code:
 * they start on the free plan with a workspace of their own, and join other workspaces by
 * invitation (`POST /api/invitations/send`, accepted by the invitee).
 * Also the e-commerce plugin's customers collection (the template shop stays for now).
 */
export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    group: 'TaskBan',
    useAsTitle: 'name',
    defaultColumns: ['name', 'mobile', 'plan', 'kind', 'active', 'lastLoginAt'],
  },
  auth: {
    disableLocalStrategy: true,
    strategies: [userOtpStrategy],
  },
  access: {
    // Users never use the admin panel (admin.user is `admins`).
    admin: () => false,
    // People see the people they work with (`colleagueIds`): their workspaces' members and their
    // project co-members. Strangers stay invisible; the panel sees everyone.
    read: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      return { id: { in: await colleagueIds(req) } }
    },
    // Accounts come from a first sign-in code or an invitation (by mobile), or from the panel.
    create: ({ req: { user } }) => isPanelUser(user),
    update: ({ req: { user } }) => {
      if (isPanelUser(user)) return true
      const id = userId(user)
      return id ? { id: { equals: id } } : false
    },
    delete: ({ req: { user } }) => isPanelUser(user),
    unlock: ({ req: { user } }) => isPanelUser(user),
  },
  hooks: {
    beforeChange: [
      guardMediaRefs([mediaFields.avatar]),
      ({ context, data, operation }) => {
        // Self-registered (and invited) people start on the free plan.
        if (operation === 'create' && context?.selfRegistration) data.plan = 'free'
        return data
      },
    ],
    afterChange: [personalWorkspace],
    // A workspace owner can't be deleted while their workspace has anyone or anything else in it;
    // their empty workspaces go with them.
    beforeDelete: [
      async ({ id, req }) => {
        const { docs } = await req.payload.find({
          collection: 'workspaces',
          where: { owner: { equals: id } },
          overrideAccess: true,
          pagination: false,
          depth: 0,
          select: { members: true },
          req,
        })
        for (const ws of docs) {
          const { totalDocs } = await req.payload.count({
            collection: 'projects',
            where: { workspace: { equals: ws.id } },
            overrideAccess: true,
            req,
          })
          if (totalDocs || (ws.members ?? []).length)
            throw new APIError('Transfer workspace ownership before deleting the owner.', 403)
        }
        if (docs.length)
          await req.payload.delete({
            collection: 'workspaces',
            where: { id: { in: docs.map((ws) => ws.id) } },
            overrideAccess: true,
            req,
          })
      },
    ],
  },
  fields: [
    /**
     * Which calendars «تقویم من» shows: `{ hiddenCals: string[], googleOn: Record<string, boolean> }`.
     * Written only by `saveCalendarPrefs`, never through the API.
     */
    {
      name: 'calendarPrefs',
      type: 'json',
      access: { create: () => false, update: () => false },
      admin: { hidden: true },
    },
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
        // The sign-in identity: only the panel changes it.
        update: ({ req: { user } }) => isPanelUser(user),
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
      // The workspace the app shows (switcher under the logo). Falls back to the first one.
      name: 'activeWorkspace',
      type: 'relationship',
      relationTo: 'workspaces',
      hooks: { beforeValidate: [activeWorkspaceIsOwn] },
      admin: { position: 'sidebar' },
    },
    {
      name: 'plan',
      type: 'select',
      defaultValue: 'free',
      options: [
        { label: 'Free', value: 'free' },
        { label: 'Pro', value: 'pro' },
      ],
      admin: { position: 'sidebar' },
      access: {
        create: ({ req: { user } }) => isPanelUser(user),
        update: ({ req: { user } }) => isPanelUser(user),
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
        create: ({ req: { user } }) => isPanelUser(user),
        update: ({ req: { user } }) => isPanelUser(user),
      },
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      admin: { description: 'Off: no new code and every session stops working.' },
      access: {
        create: ({ req: { user } }) => isPanelUser(user),
        update: ({ req: { user } }) => isPanelUser(user),
      },
    },
    {
      name: 'lastLoginAt',
      type: 'date',
      access: { create: () => false, update: () => false },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      // Heartbeat of an open app tab (`lib/presence`): the green "online" dot. Others only ever
      // get the yes/no, never the time.
      name: 'lastSeenAt',
      type: 'date',
      index: true,
      access: {
        create: () => false,
        read: ({ req }) => isPanelUser(req.user),
        update: () => false,
      },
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
