import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'

import { Secret, TOTP } from 'otpauth'

import { toAsciiDigits } from '@/lib/i18n/digits'

/**
 * Admin TOTP (two-step sign-in): device secrets encrypted at rest, codes checked with ±1 step
 * (30 s) and never accepted twice, recovery codes stored as hashes.
 */

/** The name the authenticator app shows above the code: the panel's host , else TaskBan. */
const issuer = () => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SERVER_URL ?? '').hostname || 'TaskBan'
  } catch {
    return 'TaskBan'
  }
}
const PERIOD = 30

/** AES-256 key from `TOTP_ENC_KEY` (any long random string). Losing it disables every device. */
const key = () => {
  const raw = process.env.TOTP_ENC_KEY?.trim()
  if (!raw || raw.length < 32) throw new Error('TOTP_ENC_KEY is missing or shorter than 32 characters.')
  return createHash('sha256').update(raw).digest()
}

/** `v1.<iv>.<tag>.<data>` in base64url (AES-256-GCM). */
export const encryptSecret = (plain: string): string => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), data].map((part) => (typeof part === 'string' ? part : part.toString('base64url'))).join('.')
}

export const decryptSecret = (stored: string): string => {
  const [version, iv, tag, data] = stored.split('.')
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unreadable TOTP secret.')
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')
}

/** A new device secret (base32, 160 bits) and its `otpauth://` link for the authenticator app. */
export const newDeviceSecret = (account: string) => {
  const secret = new Secret({ size: 20 })
  const totp = new TOTP({ issuer: issuer(), label: account, period: PERIOD, secret })
  return { base32: secret.base32, uri: totp.toString() }
}

/** The time step a 6-digit code matches (now, or one step either side), or null. */
export const matchStep = (base32: string, code: unknown, now = Date.now()): null | number => {
  const token = typeof code === 'string' ? toAsciiDigits(code).replace(/\s/g, '') : ''
  if (!/^\d{6}$/.test(token)) return null
  const totp = new TOTP({ period: PERIOD, secret: Secret.fromBase32(base32) })
  const delta = totp.validate({ timestamp: now, token, window: 1 })
  return delta === null ? null : Math.floor(now / 1000 / PERIOD) + delta
}

const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

/** Ten one-time codes like `k7m2q-x9p4t` (~49 bits each), shown once; only their hashes are kept. */
export const newRecoveryCodes = (count = 10): string[] =>
  Array.from({ length: count }, () => {
    const chars = Array.from(randomBytes(10), (byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length])
    return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`
  })

export const hashRecoveryCode = (code: string): string =>
  createHash('sha256').update(code.trim().toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex')

/** Index of the stored hash this code matches, or -1 (constant-time compare per hash). */
export const findRecoveryCode = (hashes: readonly string[], code: unknown): number => {
  if (typeof code !== 'string' || !code.trim()) return -1
  const wanted = Buffer.from(hashRecoveryCode(code), 'hex')
  return hashes.findIndex((hash) => {
    const stored = Buffer.from(hash, 'hex')
    return stored.length === wanted.length && timingSafeEqual(stored, wanted)
  })
}
