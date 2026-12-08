/** Client IP for rate limiting; only trustworthy behind a proxy that sets the header (TRUST_PROXY). */
export const clientIpFromHeaders = (headers: Headers | undefined): string | null => {
  if (!headers || process.env.TRUST_PROXY !== 'true') return null
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || null
}
