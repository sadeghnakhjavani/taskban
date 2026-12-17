import type { Metadata, Viewport } from 'next'
import { Vazirmatn } from 'next/font/google'
import type { ReactNode } from 'react'

import { RegisterServiceWorker } from '@/components/shell/RegisterServiceWorker'
import { Tooltips } from '@/components/Tooltips'
import { getI18n } from '@/lib/i18n/server'
import { Providers } from '@/providers'
import { InitTheme } from '@/providers/Theme/InitTheme'
import './globals.css'

// Persian + Latin in one family, so mixed text (names, numbers, English words) matches.
const vazirmatn = Vazirmatn({
  display: 'swap',
  subsets: ['arabic', 'latin'],
  variable: '--font-vazirmatn',
})

export const metadata: Metadata = {
  // The whole site is private: only the sign-in page is public, and nothing should be indexed.
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'تسک‌بان' },
  manifest: '/manifest.webmanifest',
  icons: { apple: '/icons/apple-touch-icon.png', icon: '/favicon.ico' },
  robots: { follow: false, index: false },
  title: { default: 'TaskBan', template: '%s · TaskBan' },
}

export const viewport: Viewport = {
  themeColor: [
    { color: '#fafafa', media: '(prefers-color-scheme: light)' },
    { color: '#141415', media: '(prefers-color-scheme: dark)' },
  ],
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { dir, locale, messages } = await getI18n()
  return (
    <html className={vazirmatn.variable} dir={dir} lang={locale} suppressHydrationWarning>
      <head>
        <InitTheme />
        <link href="/favicon.ico" rel="icon" sizes="32x32" />
      </head>
      <body>
        <Providers locale={locale} messages={messages}>
          {children}
          <Tooltips />
          <RegisterServiceWorker />
        </Providers>
      </body>
    </html>
  )
}
