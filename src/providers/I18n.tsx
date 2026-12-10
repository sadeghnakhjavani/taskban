'use client'

import React, { createContext, useCallback, useContext } from 'react'

import { localizeDigits } from '@/lib/i18n/digits'
import { type Locale, type MessageKey, type Messages, dirOf, translate } from '@/lib/i18n/messages'

type I18nContext = {
  dir: 'ltr' | 'rtl'
  digits: (text: string) => string // eslint-disable-line no-unused-vars
  locale: Locale
  t: (key: MessageKey, vars?: Record<string, number | string>) => string // eslint-disable-line no-unused-vars
}

const Context = createContext<I18nContext | null>(null)

export const I18nProvider: React.FC<{ children: React.ReactNode; locale: Locale; messages: Messages }> = ({
  children,
  locale,
  messages,
}) => {
  const t = useCallback<I18nContext['t']>((key, vars) => translate(messages, locale, key, vars), [messages, locale])
  const digits = useCallback((text: string) => localizeDigits(text, locale), [locale])
  return <Context.Provider value={{ dir: dirOf(locale), digits, locale, t }}>{children}</Context.Provider>
}

/** The app's direction, or undefined outside the provider (for shared `ui` primitives). */
export const useAppDir = () => useContext(Context)?.dir

export const useI18n = () => {
  const value = useContext(Context)
  if (!value) throw new Error('useI18n outside I18nProvider')
  return value
}
