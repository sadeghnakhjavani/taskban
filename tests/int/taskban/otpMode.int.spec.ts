// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getOtpMode } from '@/lib/otp/providers'

describe('OTP mode outside production', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('is always mock in development, whatever OTP_MODE says (no SMS credit spent)', () => {
    vi.stubEnv('NODE_ENV', 'development')
    for (const mode of ['sms', 'telegram', 'mock']) {
      vi.stubEnv('OTP_MODE', mode)
      expect(getOtpMode()).toBe('mock')
    }
  })

  it('uses OTP_MODE in development only with an explicit OTP_DEV_DELIVERY=true', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('OTP_MODE', 'sms')
    vi.stubEnv('OTP_DEV_DELIVERY', 'true')
    expect(getOtpMode()).toBe('sms')
  })

  it('production follows OTP_MODE', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('OTP_MODE', 'sms')
    expect(getOtpMode()).toBe('sms')
  })
})
