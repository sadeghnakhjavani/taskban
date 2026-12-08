import { maskMobile } from '@/lib/mobile/normalize'

import { OtpDeliveryError, type OtpProvider, otpText } from '../types'

/**
 * Development/test delivery through a Telegram bot: codes are posted to a single operator chat
 * (TELEGRAM_CHAT_ID), not to the end user. Uses the Bot API `sendMessage` method.
 */
export const telegramProvider = (): OtpProvider => {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!token || !chatId) {
    throw new Error('OTP_MODE=telegram requires TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.')
  }

  return {
    name: 'telegram',
    async send(message) {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        body: JSON.stringify({
          chat_id: chatId,
          text: `${maskMobile(message.mobile)}\n${otpText(message)}`,
        }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
      })
      const body = (await response.json().catch(() => null)) as {
        description?: string
        ok?: boolean
      } | null
      if (!response.ok || !body?.ok) {
        throw new OtpDeliveryError(
          `Telegram sendMessage failed: ${body?.description ?? response.status}`,
          'telegram',
        )
      }
    },
  }
}
