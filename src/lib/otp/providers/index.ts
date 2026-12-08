import type { OtpProvider } from '../types'
import { melipayamakProvider } from './melipayamak'
import { mockProvider } from './mock'
import { telegramProvider } from './telegram'

export type OtpMode = 'mock' | 'sms' | 'telegram'

/**
 * Outside production every code is generated locally and shown on the login form (mock): no SMS
 * (Melipayamak) or Bale message is ever spent on development or tests. Set
 * `OTP_DEV_DELIVERY=true` to test real delivery (`OTP_MODE`) on a dev machine on purpose.
 */
export const getOtpMode = (): OtpMode => {
  if (process.env.NODE_ENV !== 'production' && process.env.OTP_DEV_DELIVERY !== 'true') return 'mock'
  const mode = (process.env.OTP_MODE ?? 'mock').toLowerCase()
  if (mode === 'mock' || mode === 'sms' || mode === 'telegram') return mode
  throw new Error(`Unknown OTP_MODE "${mode}" (expected mock, telegram or sms).`)
}

let cached: { mode: OtpMode; provider: OtpProvider } | undefined

/** The configured provider. The mock provider is refused in production. */
export const getOtpProvider = (): OtpProvider => {
  const mode = getOtpMode()
  // Before the cache: a provider cached earlier never skips this check.
  if (
    mode === 'mock' &&
    process.env.NODE_ENV === 'production' &&
    process.env.OTP_ALLOW_MOCK_IN_PRODUCTION !== 'true'
  ) {
    throw new Error('OTP_MODE=mock is not allowed in production.')
  }
  if (cached?.mode === mode) return cached.provider
  const provider =
    mode === 'sms' ? melipayamakProvider() : mode === 'telegram' ? telegramProvider() : mockProvider
  cached = { mode, provider }
  return provider
}
