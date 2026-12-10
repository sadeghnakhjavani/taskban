import sanitizeHtml from 'sanitize-html'

/**
 * simple-mind-map writes node text and several labels straight into `innerHTML` / SVG
 * with no escaping, so every map must pass through here before it is rendered or saved.
 * Pure and isomorphic: used on load in the browser and in the collection's beforeChange hook.
 */

/** Rich node text (Quill output): formatting only, links limited to http(s). */
const RICH: sanitizeHtml.IOptions = {
  allowedTags: [
    'p',
    'br',
    'span',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'a',
    'ol',
    'ul',
    'li',
    'sub',
    'sup',
  ],
  allowedAttributes: { a: ['href', 'target', 'rel'], '*': ['style'] },
  allowedSchemes: ['http', 'https'],
  allowedStyles: {
    '*': {
      color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i],
      'background-color': [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i],
      'font-size': [/^\d{1,3}(px|em|rem|%)$/],
      'font-weight': [/^(normal|bold|\d{3})$/],
      'font-style': [/^(normal|italic)$/],
      'text-decoration': [/^[a-z\s-]+$/],
    },
  },
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' }),
  },
}

/**
 * Labels that end up inside SVG/HTML but should never carry markup. Without `<` and `>` no
 * element can be opened; entities are left alone so `&` stays readable in our React popovers.
 */
const stripMarkup = (value: string) => value.replace(/[<>]/g, '')

const RICH_KEYS = new Set(['text'])
const PLAIN_KEYS = new Set([
  'hyperlinkTitle',
  'imageTitle',
  'attachmentName',
  'note',
  'associativeLineText',
])
const URL_KEYS = new Set(['hyperlink', 'image', 'attachmentUrl'])

const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i

/** Only http(s), same-origin paths, and raster data: images survive. */
export function safeUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  const url = value.trim()
  if (!url) return ''
  if (url.startsWith('/') && !url.startsWith('//')) return url
  if (SAFE_DATA_IMAGE.test(url)) return url
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : ''
  } catch {
    return ''
  }
}

/** Objects whose `text` is a node's (or summary's) own text. */
const NODE_KEYS = new Set(['data', 'generalization'])

const asRichText = (text: string) =>
  `<p>${text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')}</p>`

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * Deep-clones `value`, cleaning every known text/URL field at any depth (nodes, summaries,
 * relationship labels, zones). The editor's rich-text plugin treats a node's plain text as HTML
 * too, so plain node text is escaped and marked rich here (once: rich text is only cleaned).
 */
export function sanitizeMindmap<T>(value: T, key = '', rich = false): T {
  if (typeof value === 'string') {
    if (RICH_KEYS.has(key)) return (rich ? sanitizeHtml(value, RICH) : value) as T
    if (PLAIN_KEYS.has(key)) return stripMarkup(value) as T
    if (URL_KEYS.has(key)) return safeUrl(value) as T
    return value
  }
  // Containers under a plain-label key (e.g. `associativeLineText: { [targetUid]: label }`) pass the key down.
  const inherited = PLAIN_KEYS.has(key) ? key : ''
  const itemKey = key === 'generalization' ? key : inherited
  if (Array.isArray(value)) return value.map((item) => sanitizeMindmap(item, itemKey)) as T
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(source)) {
      if (FORBIDDEN_KEYS.has(k)) continue
      out[k] = sanitizeMindmap(v, inherited || k, source.richText === true)
    }
    if (NODE_KEYS.has(key) && typeof source.text === 'string' && source.richText !== true) {
      out.text = asRichText(source.text)
      out.richText = true
    }
    return out as T
  }
  return value
}
