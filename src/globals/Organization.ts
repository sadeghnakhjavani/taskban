import type { GlobalConfig } from 'payload'

import { canUseWorkspace } from '@/access/taskban/projectAccess'
import { isOrgOwner } from '@/access/taskban/roles'

export const Organization: GlobalConfig = {
  slug: 'organization',
  admin: { group: 'TaskBan' },
  access: {
    read: ({ req }) => canUseWorkspace(req),
    update: ({ req }) => isOrgOwner(req.user),
  },
  fields: [
    { name: 'name', type: 'text', required: true, defaultValue: 'TaskBan' },
    { name: 'logo', type: 'upload', relationTo: 'media' },
    {
      name: 'defaultLocale',
      type: 'select',
      defaultValue: 'fa',
      options: [
        { label: 'فارسی', value: 'fa' },
        { label: 'English', value: 'en' },
      ],
    },
    {
      name: 'baleOtp',
      type: 'checkbox',
      defaultValue: false,
      label: { en: 'Sign-in codes via Bale first', fa: 'ارسال کد ورود اول از طریق بله' },
      admin: {
        description: {
          en: 'Needs BALE_SAFIR_API_KEY and BALE_SAFIR_BOT_ID; numbers without a Bale account still get an SMS.',
          fa: 'نیازمند BALE_SAFIR_API_KEY و BALE_SAFIR_BOT_ID؛ شماره‌های بدون حساب بله همچنان پیامک می‌گیرند.',
        },
      },
    },
  ],
}
