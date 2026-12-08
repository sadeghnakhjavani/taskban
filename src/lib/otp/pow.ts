import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto'

import { rateLimit } from '@/lib/rateLimit'

/**
 * Proof of work before an SMS when sign-in requests look like an attack (ALTCHA's format, no
 * service or package): the client finds `number` with sha256(salt + number) = challenge. About
 * 1-2 s in a browser for one request, so thousands of requests cost an attacker real CPU.
 */
export type PowChallenge = {
  algorithm: 'SHA-256'
  challenge: string
  maxnumber: number
  salt: string
  signature: string
}

const TTL_SECONDS = 5 * 60
const maxNumber = () => Number(process.env.OTP_POW_MAX) || 100_000

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')
const sign = (secret: string, challenge: string) =>
  createHmac('sha256', secret).update(`otp-pow:${challenge}`).digest('hex')

export const createPowChallenge = (secret: string): PowChallenge => {
  const max = maxNumber()
  const salt = `${randomBytes(12).toString('hex')}?expires=${Math.floor(Date.now() / 1000) + TTL_SECONDS}`
  const challenge = sha256(`${salt}${randomInt(0, max + 1)}`)
  return { algorithm: 'SHA-256', challenge, maxnumber: max, salt, signature: sign(secret, challenge) }
}

/** A solved, signed, unexpired challenge, accepted once. */
export const verifyPow = async (secret: string, input: unknown): Promise<boolean> => {
  if (!input || typeof input !== 'object') return false
  const { challenge, number, salt, signature } = input as Record<string, unknown>
  if (typeof challenge !== 'string' || typeof salt !== 'string' || typeof signature !== 'string')
    return false
  if (!Number.isInteger(number) || (number as number) < 0) return false
  const expires = Number(/[?&]expires=(\d+)/.exec(salt)?.[1])
  if (!expires || expires * 1000 < Date.now()) return false
  if (sha256(`${salt}${number}`) !== challenge) return false
  const expected = Buffer.from(sign(secret, challenge), 'hex')
  const actual = Buffer.from(signature, 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false
  // Single use: a solved challenge cannot pay for many requests.
  return (await rateLimit(`otp:pow:used:${challenge}`, { limit: 1, windowSeconds: TTL_SECONDS })).allowed
}
