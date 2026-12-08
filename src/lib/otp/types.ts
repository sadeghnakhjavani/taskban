export type OtpMessage = {
  code: string
  /** Canonical `+989XXXXXXXXX`. */
  mobile: string
  ttlSeconds: number
}

/** Delivery adapter for one-time codes. Selected by `OTP_MODE`. */
export interface OtpProvider {
  /** `mock` exposes codes to tests/dev; never enabled in production. `bale` goes before the main one when on. */
  readonly name: 'bale' | 'mock' | 'sms' | 'telegram'
  send(message: OtpMessage): Promise<void>
}

export class OtpDeliveryError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly detail?: unknown,
  ) {
    super(message)
    this.name = 'OtpDeliveryError'
  }
}

/** The code's text message (Persian). The code itself stays in Latin digits. */
export const otpText = ({ code, ttlSeconds }: OtpMessage) =>
  `کد ورود تسک‌بان: ${code}\nاین کد تا ${Math.round(ttlSeconds / 60).toLocaleString('fa-IR')} دقیقه معتبر است.`
