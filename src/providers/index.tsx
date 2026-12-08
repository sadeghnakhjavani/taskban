import React from 'react'

import type { Locale, Messages } from '@/lib/i18n/messages'
import { AuthProvider } from '@/providers/Auth'
import { I18nProvider } from '@/providers/I18n'
import { SonnerProvider } from '@/providers/Sonner'

import { ThemeProvider } from './Theme'

export const Providers: React.FC<{ children: React.ReactNode; locale: Locale; messages: Messages }> = ({
  children,
  locale,
  messages,
}) => (
  <ThemeProvider>
    <I18nProvider locale={locale} messages={messages}>
      <AuthProvider>
        <SonnerProvider />
        {children}
      </AuthProvider>
    </I18nProvider>
  </ThemeProvider>
)
