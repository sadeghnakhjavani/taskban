import type { CollectionConfig } from 'payload'

/**
 * Short-lived OTP challenges for `users`, stored apart from them. Only an HMAC of the code is kept.
 * Never exposed through the API; the OTP endpoints use the Local API with `overrideAccess`.
 */
export const OtpCodes: CollectionConfig = {
  slug: 'otp-codes',
  admin: { group: 'TaskBan', hidden: true, useAsTitle: 'mobile' },
  access: {
    read: () => false,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'mobile', type: 'text', index: true, required: true },
    {
      name: 'purpose',
      type: 'select',
      defaultValue: 'login',
      options: ['login'],
      required: true,
    },
    { name: 'codeHash', type: 'text', required: true },
    { name: 'expiresAt', type: 'date', index: true, required: true },
    { name: 'attempts', type: 'number', defaultValue: 0, required: true },
    { name: 'invalidated', type: 'checkbox', defaultValue: false, index: true },
    { name: 'consumedAt', type: 'date' },
  ],
}
