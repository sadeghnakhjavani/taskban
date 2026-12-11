import sharp from 'sharp'

import { type Drawing, INK, MARKER_ALPHA, PAGE_HEIGHT, PAGE_WIDTH, RULE, strokePath, strokesBounds } from '@/lib/drawing'

const INK_COLOR = '#202124'
const PAPER_COLOR = '#ffffff'
/** Output width in pixels: legible for a vision model without being huge. */
const OUT_WIDTH = 1400
const MAX_OUT_HEIGHT = 8000

/**
 * A handwritten note as a PNG (strokes on its paper, light colors), so a model can look at it.
 * Whole pages up to the last stroke, like the app's "Save as".
 */
export const drawingToPng = async (drawing: Drawing): Promise<Buffer> => {
  const bounds = strokesBounds(drawing.strokes)
  const bottom = bounds ? bounds.y + bounds.height : 0
  const height = Math.max(1, Math.ceil(bottom / PAGE_HEIGHT)) * PAGE_HEIGHT
  const rules: string[] = []
  const rule = (x: number, y: number, w: number, h: number) => rules.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`)
  if (drawing.paper !== 'plain') for (let y = RULE - 1; y < height; y += RULE) rule(0, y, PAGE_WIDTH, 1)
  if (drawing.paper === 'grid') for (let x = RULE - 1; x < PAGE_WIDTH; x += RULE) rule(x, 0, 1, height)
  const paths = drawing.strokes.map(
    (s) => `<path fill="${s.color === INK ? INK_COLOR : s.color}"${s.tool === 'marker' ? ` fill-opacity="${MARKER_ALPHA}"` : ''} d="${strokePath(s)}"/>`,
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${height}" viewBox="0 0 ${PAGE_WIDTH} ${height}">
<rect width="100%" height="100%" fill="${PAPER_COLOR}"/>
<g fill="${INK_COLOR}" fill-opacity="0.14">${rules.join('')}</g>
${paths.join('\n')}
</svg>`
  const scale = Math.min(OUT_WIDTH / PAGE_WIDTH, MAX_OUT_HEIGHT / height)
  return sharp(Buffer.from(svg), { density: 72 * scale })
    .resize({ width: Math.round(PAGE_WIDTH * scale) })
    .png()
    .toBuffer()
}
