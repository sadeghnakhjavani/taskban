import { toLocalMobile } from '@/lib/mobile/normalize'

import { OtpDeliveryError, type OtpProvider } from '../types'

/**
 * MeliPayamak SMS (https://www.melipayamak.com/api/). Two documented REST methods:
 *
 * - `SendOtp` (default): POST https://rest.payamak-panel.com/api/SendSMS/SendOtp
 *   with `username`, `password`, `to`, `from`, `code`; the panel renders its OTP template.
 * - `BaseServiceNumber` (shared service line + approved pattern), when MELIPAYAMAK_BODY_ID is set:
 *   POST https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber
 *   with `username`, `password`, `to`, `bodyId`, `text` (pattern arguments separated by `;`).
 *
 * Both answer with a `recId` (success) or an error code (≤ 0, or one of the documented small
 * numbers). The REST endpoints wrap it as `{ Value, RetStatus, StrRetStatus }`.
 */
const BASE_URL = 'https://rest.payamak-panel.com/api/SendSMS'

type RestResponse = { RetStatus?: number; StrRetStatus?: string; Value?: string }

/** recIds are long numeric strings; short or non-positive values are documented error codes. */
export const isRecId = (value: unknown) => typeof value === 'string' && /^\d{6,}$/.test(value)

export const melipayamakProvider = (): OtpProvider => {
  const username = process.env.MELIPAYAMAK_USERNAME
  const password = process.env.MELIPAYAMAK_PASSWORD
  const from = process.env.MELIPAYAMAK_FROM
  const bodyId = process.env.MELIPAYAMAK_BODY_ID
  if (!username || !password || (!from && !bodyId)) {
    throw new Error(
      'OTP_MODE=sms requires MELIPAYAMAK_USERNAME, MELIPAYAMAK_PASSWORD and MELIPAYAMAK_FROM or MELIPAYAMAK_BODY_ID.',
    )
  }

  return {
    name: 'sms',
    async send(message) {
      const to = toLocalMobile(message.mobile)
      const [endpoint, params] = bodyId
        ? ['BaseServiceNumber', { bodyId, password, text: message.code, to, username }]
        : ['SendOtp', { code: message.code, from: from!, password, to, username }]

      const response = await fetch(`${BASE_URL}/${endpoint}`, {
        body: new URLSearchParams(params as Record<string, string>),
        headers: { Accept: 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
      })
      const body = (await response.json().catch(() => null)) as RestResponse | string | null
      const value = typeof body === 'string' ? body : body?.Value
      if (!response.ok || !isRecId(value)) {
        throw new OtpDeliveryError(
          `MeliPayamak ${endpoint} failed: ${typeof body === 'object' && body?.StrRetStatus ? body.StrRetStatus : (value ?? response.status)}`,
          'sms',
          body,
        )
      }
    },
  }
}
