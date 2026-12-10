/**
 * "Save as" for a handwritten note: PNG, JPG, SVG and PDF of the title and the paper with its
 * ruling and strokes, always on the light colors (made to be sent and printed). Client only.
 */
import { type Drawing, INK, MARKER_ALPHA, PAGE_HEIGHT, PAGE_WIDTH, RULE, strokePath, strokesBounds } from './drawing'
import { textDir } from '@/utilities/textDir'

export type ExportFormat = 'jpg' | 'pdf' | 'png' | 'svg'
export type ExportInput = { dir: 'ltr' | 'rtl'; drawing: Drawing; paperColor: string; title: string }

const INK_COLOR = '#202124'
const RULE_COLOR = 'rgba(32,33,36,.14)'
const PAD = 40
const TITLE_SIZE = 34
const TITLE_LINE = 56
/** Pixels per page unit, lowered for very long notes (browsers limit the size of a canvas). */
const SCALE = 2
const MAX_SIDE = 16_000
const MAX_AREA = 16_700_000

type Sheet = ExportInput & { family: string; header: number; height: number; lines: string[]; rtl: boolean }

const titleFont = (family: string) => `600 ${TITLE_SIZE}px ${family}`

/** Splits the title into lines that fit the page (long words are cut). */
const wrap = (ctx: CanvasRenderingContext2D, text: string, max: number) => {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width <= max) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const char of word) {
      if (line && ctx.measureText(line + char).width > max) {
        lines.push(line)
        line = ''
      }
      line += char
    }
  }
  if (line) lines.push(line)
  return lines
}

const layout = async (input: ExportInput): Promise<Sheet> => {
  const family = getComputedStyle(document.body).fontFamily
  const title = input.title.trim()
  await document.fonts.load(titleFont(family), title).catch(() => {})
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.font = titleFont(family)
  const lines = wrap(ctx, title, PAGE_WIDTH - 2 * PAD)
  const header = lines.length ? lines.length * TITLE_LINE + PAD : 0
  // Whole pages up to the last stroke: the empty pages the paper grew ahead are left out.
  const bounds = strokesBounds(input.drawing.strokes)
  const bottom = bounds ? bounds.y + bounds.height : 0
  const height = header + Math.max(1, Math.ceil(bottom / PAGE_HEIGHT)) * PAGE_HEIGHT
  return { ...input, family, header, height, lines, rtl: (textDir(title) ?? input.dir) === 'rtl' }
}

/** Draws `height` units of the sheet from `top`; strokes below `until` are left for the next page. */
const render = (sheet: Sheet, top: number, height: number, scale: number, until = top + height) => {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(PAGE_WIDTH * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.fillStyle = sheet.paperColor
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.setTransform(scale, 0, 0, scale, 0, -top * scale)

  ctx.fillStyle = INK_COLOR
  ctx.font = titleFont(sheet.family)
  ctx.direction = sheet.rtl ? 'rtl' : 'ltr'
  ctx.textAlign = sheet.rtl ? 'right' : 'left'
  sheet.lines.forEach((line, i) => ctx.fillText(line, sheet.rtl ? PAGE_WIDTH - PAD : PAD, PAD + i * TITLE_LINE + TITLE_SIZE))

  ctx.translate(0, sheet.header)
  const { paper, strokes } = sheet.drawing
  const body = Math.max(sheet.height, top + height) - sheet.header
  ctx.fillStyle = RULE_COLOR
  if (paper !== 'plain') for (let y = RULE - 1; y < body; y += RULE) ctx.fillRect(0, y, PAGE_WIDTH, 1)
  if (paper === 'grid') for (let x = RULE - 1; x < PAGE_WIDTH; x += RULE) ctx.fillRect(x, 0, 1, body)
  ctx.beginPath()
  ctx.rect(0, 0, PAGE_WIDTH, until - sheet.header)
  ctx.clip()
  for (const s of strokes) {
    ctx.globalAlpha = s.tool === 'marker' ? MARKER_ALPHA : 1
    ctx.fillStyle = s.color === INK ? INK_COLOR : s.color
    ctx.fill(new Path2D(strokePath(s)))
  }
  return canvas
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('empty image'))), type, 0.92))

const image = (sheet: Sheet, type: string) => {
  const scale = Math.min(SCALE, MAX_SIDE / sheet.height, Math.sqrt(MAX_AREA / (PAGE_WIDTH * sheet.height)))
  return toBlob(render(sheet, 0, sheet.height, scale), type)
}

const escapeXml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const svg = (sheet: Sheet) => {
  const { header, height, rtl } = sheet
  const { paper, strokes } = sheet.drawing
  const body = height - header
  const rules: string[] = []
  const rule = (x: number, y: number, w: number, h: number) => rules.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`)
  if (paper !== 'plain') for (let y = RULE - 1; y < body; y += RULE) rule(0, y, PAGE_WIDTH, 1)
  if (paper === 'grid') for (let x = RULE - 1; x < PAGE_WIDTH; x += RULE) rule(x, 0, 1, body)
  const title = sheet.lines.map(
    // With direction=rtl, "start" is the right-hand end of the line.
    (line, i) => `<text x="${rtl ? PAGE_WIDTH - PAD : PAD}" y="${PAD + i * TITLE_LINE + TITLE_SIZE}" direction="${rtl ? 'rtl' : 'ltr'}">${escapeXml(line)}</text>`,
  )
  const paths = strokes.map(
    (s) => `<path fill="${s.color === INK ? INK_COLOR : s.color}"${s.tool === 'marker' ? ` fill-opacity="${MARKER_ALPHA}"` : ''} d="${strokePath(s)}"/>`,
  )
  const source = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${height}" viewBox="0 0 ${PAGE_WIDTH} ${height}">
<rect width="100%" height="100%" fill="${sheet.paperColor}"/>
<g fill="${INK_COLOR}" font-family="${escapeXml(`${sheet.family}, Vazirmatn, Tahoma, sans-serif`)}" font-size="${TITLE_SIZE}" font-weight="600">${title.join('')}</g>
<g transform="translate(0 ${header})">
<g fill="${INK_COLOR}" fill-opacity="0.14">${rules.join('')}</g>
${paths.join('\n')}
</g>
</svg>
`
  return new Blob([source], { type: 'image/svg+xml' })
}

/** Where each PDF page starts and ends: a page break goes between lines of writing when it can. */
const pageBreaks = (sheet: Sheet) => {
  const spans = sheet.drawing.strokes.map((s) => {
    let y0 = Infinity
    let y1 = -Infinity
    for (let i = 1; i < s.points.length; i += 3) {
      y0 = Math.min(y0, s.points[i]!)
      y1 = Math.max(y1, s.points[i]!)
    }
    return [y0 - s.size / 2 + sheet.header, y1 + s.size / 2 + sheet.header] as const
  })
  const end = Math.max(sheet.lines.length ? sheet.header : 0, ...spans.map((s) => s[1]))
  const pages: [number, number][] = []
  let top = 0
  do {
    let cut = top + PAGE_HEIGHT
    // Look up to a quarter page back for a height no stroke crosses.
    for (let y = cut; y > top + PAGE_HEIGHT * 0.75; y -= 4) {
      // …and that leaves the next page's first line a margin at its top.
      if (spans.every(([a, b]) => y <= a - 24 || y >= b)) {
        cut = y
        break
      }
    }
    pages.push([top, cut])
    top = cut
  } while (top < end)
  return pages
}

/** A PDF of A4 pages, each one a JPEG of its part of the sheet (so Persian text is already shaped). */
const pdf = async (sheet: Sheet) => {
  const encoder = new TextEncoder()
  const chunks: BlobPart[] = []
  const offsets: number[] = []
  let length = 0
  const write = (data: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, dict: string, stream?: string | Uint8Array<ArrayBuffer>) => {
    offsets[id] = length
    write(`${id} 0 obj\n${dict}\n`)
    if (stream !== undefined) {
      write('stream\n')
      write(stream)
      write('\nendstream\n')
    }
    write('endobj\n')
  }

  const pages = pageBreaks(sheet)
  const [w, h] = [595.28, 841.89]
  write('%PDF-1.4\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)
  for (const [i, [top, bottom]] of pages.entries()) {
    const id = 3 + i * 3
    const canvas = render(sheet, top, PAGE_HEIGHT, SCALE, bottom)
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg')).arrayBuffer())
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im Do Q`
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`)
    object(id + 1, `<< /Length ${content.length} >>`, content)
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
      jpeg,
    )
  }
  const xref = length
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (const offset of offsets.slice(1)) write(`${String(offset).padStart(10, '0')} 00000 n \n`)
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(chunks, { type: 'application/pdf' })
}

const fileName = (title: string) =>
  title
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .trim()
    .slice(0, 80) || 'note'

export const exportDrawing = async (format: ExportFormat, input: ExportInput) => {
  const sheet = await layout(input)
  const blob =
    format === 'pdf' ? await pdf(sheet) : format === 'svg' ? svg(sheet) : await image(sheet, format === 'png' ? 'image/png' : 'image/jpeg')
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileName(input.title)}.${format}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
