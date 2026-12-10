/**
 * Handwriting on a note: pen/stylus strokes kept as points (not pixels), so a drawing can be
 * opened again, continued and erased, and draws crisp at any size. Client-safe.
 */
import { getStroke, type StrokeOptions } from 'perfect-freehand'

/** `line`: a straight horizontal rule (even width, round ends). */
export type DrawTool = 'line' | 'marker' | 'pen'
export type PaperKind = 'grid' | 'lined' | 'plain'

/** `points` is flat: x, y, pressure, x, y, pressure… in page units (`PAGE_WIDTH` wide). */
export type Stroke = { color: string; points: number[]; size: number; tool: DrawTool }
export type Drawing = { height: number; paper: PaperKind; strokes: Stroke[]; v: 1 }

export const PAGE_WIDTH = 1000
/** Space between ruled lines / grid squares, in page units. */
export const RULE = 44
/** One "page" of paper (A4 ratio); the paper grows by a page as you write near its end. */
export const PAGE_HEIGHT = 1414
export const MAX_HEIGHT = PAGE_HEIGHT * 20
const MAX_STROKES = 5000
const MAX_POINTS = 120_000

/** `ink` follows the theme (black on light paper, white on dark). */
export const INK = 'ink'
export const PEN_COLORS = [INK, '#1a73e8', '#d93025', '#188038', '#f29900', '#9334e6'] as const
export const MARKER_COLORS = ['#fdd663', '#81c995', '#8ab4f8', '#f28b82', '#d7aefb'] as const

export const strokeOptions = (s: Pick<Stroke, 'size' | 'tool'>, pen: boolean, last = true): StrokeOptions =>
  s.tool === 'marker'
    ? { last, simulatePressure: false, size: s.size, smoothing: 0.6, streamline: 0.4, thinning: 0 }
    : { last, simulatePressure: !pen, size: s.size, smoothing: 0.5, start: { taper: 0 }, streamline: 0.35, thinning: 0.6 }

/** A capsule around the segment from the first to the last point. */
const capsule = (s: Stroke): number[][] => {
  const n = s.points.length
  const [x0, y0, x1, y1] = [s.points[0]!, s.points[1]!, s.points[n - 3]!, s.points[n - 2]!]
  const r = s.size / 2
  const a = Math.atan2(y1 - y0, x1 - x0)
  const out: number[][] = []
  for (let i = 0; i <= 8; i++) {
    const t = a - Math.PI / 2 + (Math.PI * i) / 8
    out.push([x1 + Math.cos(t) * r, y1 + Math.sin(t) * r])
  }
  for (let i = 0; i <= 8; i++) {
    const t = a + Math.PI / 2 + (Math.PI * i) / 8
    out.push([x0 + Math.cos(t) * r, y0 + Math.sin(t) * r])
  }
  return out
}

/** The stroke outline as polygon points. */
export const outline = (s: Stroke, last = true): number[][] => {
  if (s.tool === 'line') return capsule(s)
  const pts: number[][] = []
  for (let i = 0; i + 2 < s.points.length; i += 3) pts.push([s.points[i]!, s.points[i + 1]!, s.points[i + 2]!])
  // Pressure is always stored; a mouse/finger stroke stores 0.5 everywhere and gets simulated pressure.
  const pen = pts.some((p) => p[2] !== 0.5)
  return getStroke(pts, strokeOptions(s, pen, last))
}

const avg = (a: number, b: number) => (a + b) / 2
/** SVG path data for an outline (quadratic curves through midpoints: smooth, small). */
export const outlinePath = (points: number[][]): string => {
  const len = points.length
  if (len < 4) return ''
  let a = points[0]!
  let b = points[1]!
  const c = points[2]!
  let d = `M${a[0]!.toFixed(1)},${a[1]!.toFixed(1)} Q${b[0]!.toFixed(1)},${b[1]!.toFixed(1)} ${avg(b[0]!, c[0]!).toFixed(1)},${avg(b[1]!, c[1]!).toFixed(1)} T`
  for (let i = 2; i < len - 1; i++) {
    a = points[i]!
    b = points[i + 1]!
    d += `${avg(a[0]!, b[0]!).toFixed(1)},${avg(a[1]!, b[1]!).toFixed(1)} `
  }
  return `${d}Z`
}

/** Straight-edged path (for lines: curves through midpoints would round the capsule off). */
const polygonPath = (points: number[][]) => `M${points.map((p) => `${p[0]!.toFixed(1)},${p[1]!.toFixed(1)}`).join(' L')} Z`

export const strokePath = (s: Stroke) => (s.tool === 'line' ? polygonPath(outline(s)) : outlinePath(outline(s)))

export const MARKER_ALPHA = 0.4

/** The area the strokes cover, padded, for previews that show the writing and not the empty page. */
export const strokesBounds = (strokes: Stroke[]) => {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const s of strokes) {
    const r = s.size
    for (let i = 0; i + 1 < s.points.length; i += 3) {
      const x = s.points[i]!
      const y = s.points[i + 1]!
      if (x - r < x0) x0 = x - r
      if (y - r < y0) y0 = y - r
      if (x + r > x1) x1 = x + r
      if (y + r > y1) y1 = y + r
    }
  }
  if (!Number.isFinite(x0)) return null
  const pad = 24
  // Keep the full page width so handwriting keeps its size and place across notes.
  return { height: Math.max(120, y1 - y0 + 2 * pad), width: PAGE_WIDTH, x: 0, y: Math.max(0, y0 - pad) }
}

const isColor = (c: unknown): c is string => c === INK || (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits

/** A drawing as stored: checked and rounded (it comes from the client). Null when there is nothing. */
export const parseDrawing = (value: unknown): Drawing | null => {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<Drawing>
  if (!Array.isArray(raw.strokes)) return null
  let budget = MAX_POINTS * 3
  const strokes: Stroke[] = []
  for (const s of raw.strokes.slice(0, MAX_STROKES)) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.points) || !isColor(s.color)) continue
    const tool: DrawTool = s.tool === 'marker' || s.tool === 'line' ? s.tool : 'pen'
    const size = Math.min(80, Math.max(1, Number(s.size) || 4))
    const points: number[] = []
    for (let i = 0; i + 2 < s.points.length && budget > 0; i += 3, budget -= 3) {
      const [x, y, p] = [Number(s.points[i]), Number(s.points[i + 1]), Number(s.points[i + 2])]
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      points.push(round(Math.min(PAGE_WIDTH, Math.max(0, x)), 1), round(Math.min(MAX_HEIGHT, Math.max(0, y)), 1), round(Math.min(1, Math.max(0, Number.isFinite(p) ? p : 0.5)), 2))
    }
    if (points.length) strokes.push({ color: s.color, points, size, tool })
  }
  if (!strokes.length) return null
  const paper: PaperKind = raw.paper === 'grid' || raw.paper === 'lined' ? raw.paper : 'plain'
  const height = Math.min(MAX_HEIGHT, Math.max(PAGE_HEIGHT, Number(raw.height) || PAGE_HEIGHT))
  return { height, paper, strokes, v: 1 }
}
