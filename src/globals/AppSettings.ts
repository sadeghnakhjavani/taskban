import type { GlobalConfig } from 'payload'

import { canUseApp } from '@/access/taskban/projectAccess'
import { isPanelUser } from '@/access/taskban/roles'

/** App-wide settings, managed from the panel. Names and logos belong to each workspace. */
export const AppSettings: GlobalConfig = {
  slug: 'app-settings',
  label: { en: 'App settings', fa: 'تنظیمات برنامه' },
  admin: { group: 'TaskBan' },
  access: {
    read: ({ req }) => canUseApp(req),
    update: ({ req }) => isPanelUser(req.user),
  },
  fields: [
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
