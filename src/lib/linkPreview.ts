import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

export type LinkPreview = {
  description: null | string
  image: null | string
  siteName: null | string
  title: null | string
  url: string
}

const MAX_BYTES = 512 * 1024
const TIMEOUT_MS = 6000
const MAX_REDIRECTS = 4
const MAX_LINKS = 6

/** http(s) links in free text, in order, without duplicates or trailing punctuation. */
export const extractUrls = (text: string): string[] => {
  const found = text.match(/\bhttps?:\/\/[^\s<>"'«»]+/gi) ?? []
  const urls: string[] = []
  for (const raw of found) {
    const url = raw.replace(/[.,;:!?،؛)\]}]+$/u, '')
    try {
      const parsed = new URL(url)
      if (!['http:', 'https:'].includes(parsed.protocol)) continue
    } catch {
      continue
    }
    if (!urls.includes(url)) urls.push(url)
    if (urls.length >= MAX_LINKS) break
  }
  return urls
}

/** Loopback, private, link-local, CGNAT, multicast and other non-public ranges. */
const BLOCKED = new net.BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 16],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  BLOCKED.addSubnet(address, prefix, 'ipv4')
for (const [address, prefix] of [
  ['::', 96], // unspecified, loopback and IPv4-compatible
  ['64:ff9b::', 96], // NAT64
  ['100::', 64],
  ['2002::', 16], // 6to4
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  BLOCKED.addSubnet(address, prefix, 'ipv6')

/** IPv4 rules also catch the IPv6 spellings of an IPv4 address (`::ffff:7f00:1`). */
export const isPrivateAddress = (address: string): boolean => {
  const family = net.isIP(address)
  return !family || BLOCKED.check(address, family === 4 ? 'ipv4' : 'ipv6')
}

/** DNS lookup that refuses non-public addresses; used at connect time so rebinding cannot slip past. */
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4)
    const list = (addresses as dns.LookupAddress[]).filter((a) => !isPrivateAddress(a.address))
    if (!list.length) return callback(new Error('Blocked address'), '', 4)
    if ((options as dns.LookupOptions).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list)
    callback(null, list[0]!.address, list[0]!.family)
  })
}

type Fetched = { body: string; contentType: string; url: string }

const get = (url: URL): Promise<{ location?: string; status: number; body: string; contentType: string }> =>
  new Promise((resolve, reject) => {
    if (net.isIP(url.hostname.replace(/^\[|\]$/g, '')) && isPrivateAddress(url.hostname.replace(/^\[|\]$/g, '')))
      return reject(new Error('Blocked address'))
    if (url.port && !['80', '443'].includes(url.port)) return reject(new Error('Blocked port'))
    const lib = url.protocol === 'https:' ? https : http
    const req = lib.get(
      url,
      {
        headers: {
          accept: 'text/html,application/xhtml+xml',
          'accept-language': 'fa,en;q=0.8',
          'user-agent': 'Mozilla/5.0 (compatible; TaskBanLinkPreview/1.0)',
        },
        lookup: safeLookup,
        // `timeout` only counts silence; the signal also ends a page that trickles in.
        signal: AbortSignal.timeout(TIMEOUT_MS),
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const status = res.statusCode ?? 0
        const contentType = String(res.headers['content-type'] ?? '')
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume()
          return resolve({ body: '', contentType, location: res.headers.location, status })
        }
        if (!/text\/html|application\/xhtml/i.test(contentType)) {
          res.destroy()
          return resolve({ body: '', contentType, status })
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          chunks.push(chunk)
          // The <head> is all we need.
          if (size >= MAX_BYTES) res.destroy()
        })
        const done = () => resolve({ body: decode(Buffer.concat(chunks), contentType), contentType, status })
        res.on('end', done)
        res.on('close', done)
        res.on('error', done)
      },
    )
    req.on('timeout', () => req.destroy(new Error('Timeout')))
    req.on('error', reject)
  })

const decode = (buffer: Buffer, contentType: string) => {
  const head = buffer.subarray(0, 4096).toString('latin1')
  const charset = (/charset=["']?([\w-]+)/i.exec(contentType)?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] || 'utf-8').toLowerCase()
  try {
    return new TextDecoder(charset).decode(buffer)
  } catch {
    return buffer.toString('utf8')
  }
}

const fetchHtml = async (start: string): Promise<Fetched | null> => {
  let url = new URL(start)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!['http:', 'https:'].includes(url.protocol)) return null
    const res = await get(url)
    if (res.location) {
      url = new URL(res.location, url)
      continue
    }
    if (res.status < 200 || res.status >= 300 || !res.body) return null
    return { body: res.body, contentType: res.contentType, url: url.toString() }
  }
  return null
}

const ENTITIES: Record<string, string> = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"' }
const unescape = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim()

const clip = (text: null | string | undefined, max: number) => {
  if (!text) return null
  const clean = unescape(text)
  return clean ? (clean.length > max ? `${clean.slice(0, max - 1)}…` : clean) : null
}

/** `<meta property|name="key" content="…">` in either attribute order. */
const meta = (html: string, keys: string[]): null | string => {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase()
    if (!key || !keys.includes(key)) continue
    const content = /\bcontent\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? /\bcontent\s*=\s*'([^']*)'/i.exec(tag)?.[1]
    if (content?.trim()) return content
  }
  return null
}

const absolute = (value: null | string, base: string): null | string => {
  if (!value) return null
  try {
    const url = new URL(unescape(value), base)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

/** Title, description, image and site name of a public web page; a bare entry when it cannot be read. */
export const fetchLinkPreview = async (url: string): Promise<LinkPreview> => {
  const empty: LinkPreview = { description: null, image: null, siteName: null, title: null, url }
  try {
    const page = await fetchHtml(url)
    if (!page) return empty
    const head = page.body.slice(0, MAX_BYTES)
    const icon = /<link\b[^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/i.exec(head)?.[0]
    const iconHref = icon ? /\bhref\s*=\s*["']([^"']+)["']/i.exec(icon)?.[1] ?? null : null
    return {
      description: clip(meta(head, ['og:description', 'twitter:description', 'description']), 300),
      image:
        absolute(meta(head, ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src']), page.url) ??
        absolute(iconHref, page.url),
      siteName: clip(meta(head, ['og:site_name', 'application-name']), 80),
      title: clip(meta(head, ['og:title', 'twitter:title']) ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1], 200),
      url,
    }
  } catch {
    return empty
  }
}
