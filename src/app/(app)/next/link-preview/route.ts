import type { NextRequest } from 'next/server'

import { getCurrentUser } from '@/lib/auth/currentUser'
import { fetchLinkPreview, type LinkPreview } from '@/lib/linkPreview'
import { rateLimit } from '@/lib/rateLimit'

const TTL_MS = 60 * 60 * 1000
/** A page that could not be read is tried again sooner. */
const MISS_TTL_MS = 5 * 60 * 1000
const MAX_ENTRIES = 500
const cache = new Map<string, { link: LinkPreview; until: number }>()

const answer = (link: LinkPreview) =>
  Response.json(
    { ...link, hidden: false },
    { headers: { 'Cache-Control': 'private, max-age=3600' } },
  )

/**
 * The preview of one web page, for links in a card's description and comments. Signed-in users
 * only; `fetchLinkPreview` refuses non-public addresses. A route, not a server action: actions run
 * one at a time, and a slow site would hold up sending a comment.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const user = await getCurrentUser()
  if (!user) return new Response(null, { status: 401 })

  const url = request.nextUrl.searchParams.get('url') ?? ''
  if (url.length > 2000 || !/^https?:\/\//i.test(url) || !URL.canParse(url))
    return new Response(null, { status: 400 })

  const known = cache.get(url)
  if (known && known.until > Date.now()) return answer(known.link)

  const limit = await rateLimit(`link-preview:${user.id}`, { limit: 40, windowSeconds: 60 })
  if (!limit.allowed)
    return new Response(null, {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSeconds) },
    })

  const link = await fetchLinkPreview(url)
  cache.delete(url)
  cache.set(url, { link, until: Date.now() + (link.title ? TTL_MS : MISS_TTL_MS) })
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!)
  return answer(link)
}
