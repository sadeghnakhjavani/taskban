import { maskMobile } from '@/lib/mobile/normalize'

import type { OtpMessage, OtpProvider } from '../types'

type Sent = OtpMessage & { sentAt: number }

const globalOutbox = globalThis as unknown as { __taskbanOtpOutbox?: Map<string, Sent> }
const outbox: Map<string, Sent> = (globalOutbox.__taskbanOtpOutbox ??= new Map())

/**
 * Development/test provider: nothing leaves the server. The code is logged and kept in an in-memory
 * outbox so tests can read it. The OTP service refuses this provider when NODE_ENV=production.
 */
export const mockProvider: OtpProvider = {
  name: 'mock',
  async send(message) {
    outbox.set(message.mobile, { ...message, sentAt: Date.now() })
    console.info(`[otp:mock] ${maskMobile(message.mobile)} → ${message.code}`)
  },
}

/** Last code "sent" to a mobile by the mock provider (tests and local dev only). */
export const peekMockOtp = (mobile: string) => outbox.get(mobile)?.code
