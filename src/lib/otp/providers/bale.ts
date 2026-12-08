import { randomUUID } from 'crypto'

import { OtpDeliveryError, type OtpProvider } from '../types'

/**
 * Bale Safir (https://docs.bale.ai/safir): the code goes to the Bale account registered with the
 * mobile number, through Bale's verification-code bot. POST https://safir.bale.ai/api/v3/send_message
 * with the `api-access-key` header and `{ request_id, bot_id, phone_number, message_data: {
 * otp_message: { otp } } }`. Success answers `{ message_id }`; failures carry a numeric code, e.g.
 * 17 NotBaleUser (no Bale account), 3 RateLimitExceeded, 20 PaymentRequired.
 *
 * Optional: `null` when BALE_SAFIR_API_KEY / BALE_SAFIR_BOT_ID are not set, so stores that turn
 * Bale on still get their codes by SMS.
 */
const URL = 'https://safir.bale.ai/api/v3/send_message'

type SafirResponse = {
  code?: number
  error_data?: { code?: number; description?: string }[]
  message?: string
  message_id?: string
}

export const baleProvider = (): null | OtpProvider => {
  const apiKey = process.env.BALE_SAFIR_API_KEY
  const botId = Number(process.env.BALE_SAFIR_BOT_ID)
  if (!apiKey || !botId) return null

  return {
    name: 'bale',
    async send(message) {
      const response = await fetch(URL, {
        body: JSON.stringify({
          bot_id: botId,
          message_data: { otp_message: { otp: message.code } },
          // `+989…` → `989…`
          phone_number: message.mobile.replace(/^\+/, ''),
          request_id: randomUUID(),
        }),
        headers: { 'api-access-key': apiKey, 'Content-Type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
      })
      const body = (await response.json().catch(() => null)) as null | SafirResponse
      const failure = body?.error_data?.[0]
      if (!response.ok || !body?.message_id || failure) {
        throw new OtpDeliveryError(
          `Bale Safir send_message failed: ${failure?.code ?? body?.code ?? response.status} ${failure?.description ?? body?.message ?? ''}`.trim(),
          'bale',
          body,
        )
      }
    },
  }
}
