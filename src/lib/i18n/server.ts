import { cookies } from 'next/headers'

import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  MESSAGES,
  type Locale,
  type MessageKey,
  dirOf,
  isLocale,
  translate,
} from './messages'

/** The interface language: the `taskban-locale` cookie, else Persian. */
export const getLocale = async (): Promise<Locale> => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value
  return isLocale(value) ? value : DEFAULT_LOCALE
}

export const getI18n = async () => {
  const locale = await getLocale()
  const messages = MESSAGES[locale]
  return {
    dir: dirOf(locale),
    locale,
    messages,
    t: (key: MessageKey, vars?: Record<string, number | string>) => translate(messages, locale, key, vars),
  }
}
