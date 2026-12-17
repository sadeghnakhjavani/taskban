'use client'

import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardPaste,
  CloudOff,
  Copy,
  Droplet,
  EllipsisVertical,
  Eraser,
  Grid3x3,
  Hand,
  Highlighter,
  Lasso,
  Loader2,
  Minus,
  Paintbrush,
  Palette,
  PenLine,
  Redo2,
  Save,
  Scissors,
  Square,
  StretchHorizontal,
  Trash2,
  Undo2,
  Lock,
  LockOpen,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

import {
  type DrawTool,
  type Drawing,
  INK,
  MARKER_ALPHA,
  MARKER_COLORS,
  MAX_HEIGHT,
  outline,
  outlinePath,
  strokePath,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  type PaperKind,
  PEN_COLORS,
  RULE,
  type Stroke,
} from '@/lib/drawing'
import { exportDrawing, type ExportFormat } from '@/lib/drawingExport'
import { NOTE_PALETTE } from '@/lib/noteTypes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { useHistoryLayer } from '@/utilities/useHistoryLayer'

import { noteStyle } from './NoteParts'
import { COLOR_NAMES, useDateFormat } from './NoteToolbar'

type Tool = 'eraser' | 'line' | 'select' | DrawTool
type Box = { x0: number; x1: number; y0: number; y1: number }
type Point = [number, number]

const PEN_SIZES = [3, 6, 12]
const MARKER_SIZES = [18, 28, 40]
const ERASER_RADIUS = 14
const MAX_WIDTH = 900
const MIN_ZOOM = 0.5
const MAX_ZOOM = 4
const EXPORT_FORMATS: ExportFormat[] = ['png', 'jpg', 'pdf', 'svg']
/** Strokes cut or copied, kept while the page is open (also from one note to another). */
let clipboard: Stroke[] = []

/** Each stroke's outline as a Path2D, made once (strokes never change once drawn). */
const paths = new WeakMap<Stroke, { box: [number, number]; path: Path2D }>()
const pathOf = (s: Stroke) => {
  let hit = paths.get(s)
  if (!hit) {
    let y0 = Infinity
    let y1 = -Infinity
    for (let i = 1; i < s.points.length; i += 3) {
      y0 = Math.min(y0, s.points[i]!)
      y1 = Math.max(y1, s.points[i]!)
    }
    hit = { box: [y0 - s.size, y1 + s.size], path: new Path2D(strokePath(s)) }
    paths.set(s, hit)
  }
  return hit
}

const paint = (ctx: CanvasRenderingContext2D, s: Stroke, ink: string, path: Path2D) => {
  ctx.globalAlpha = s.tool === 'marker' ? MARKER_ALPHA : 1
  ctx.fillStyle = s.color === INK ? ink : s.color
  ctx.fill(path)
}

/** Distance from point p to segment a–b. */
const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

const inPolygon = (x: number, y: number, poly: Point[]) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!
    const [xj, yj] = poly[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const boxOf = (strokes: Stroke[]): Box | null => {
  if (!strokes.length) return null
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }
  for (const s of strokes) {
    const r = s.size / 2 + 6
    for (let i = 0; i + 1 < s.points.length; i += 3) {
      b.x0 = Math.min(b.x0, s.points[i]! - r)
      b.x1 = Math.max(b.x1, s.points[i]! + r)
      b.y0 = Math.min(b.y0, s.points[i + 1]! - r)
      b.y1 = Math.max(b.y1, s.points[i + 1]! + r)
    }
  }
  return b
}

const moved = (s: Stroke, dx: number, dy: number): Stroke => ({
  ...s,
  points: s.points.map((v, i) => (i % 3 === 0 ? Math.min(PAGE_WIDTH, Math.max(0, v + dx)) : i % 3 === 1 ? Math.max(0, v + dy) : v)),
})

/** A straight horizontal stroke from x0 to x1 (even points, even width). */
const lineStroke = (x0: number, x1: number, y: number, color: string, size: number): Stroke => {
  const [a, b] = x0 < x1 ? [x0, x1] : [x1, x0]
  const points: number[] = []
  const steps = Math.max(1, Math.ceil((b - a) / 6))
  for (let i = 0; i <= steps; i++) points.push(a + ((b - a) * i) / steps, y, 0.5)
  return { color, points, size, tool: 'line' }
}

/**
 * Full-screen handwriting paper, made for a tablet pen (S Pen, Apple Pencil, Wacom…): pressure
 * sets the line width, the palm is ignored while the pen writes, and fingers scroll the page.
 * Strokes are kept as points (src/lib/drawing.ts), so the drawing stays editable.
 */
export type PadResult = { color: string; drawing: Drawing | null; title: string }

export const HandwritingPad: React.FC<{
  color: string
  initial: Drawing | null
  /** "Save": the drawing (null when empty), the note color picked on the paper and the title. */
  onDone: (result: PadResult) => void // eslint-disable-line no-unused-vars
  /** Saves while you write (a note that exists already); resolves false when saving failed. */
  onSave?: (result: PadResult) => Promise<boolean> // eslint-disable-line no-unused-vars
  /** The share button, as on a whiteboard (the note's owner only). */
  share?: React.ReactNode
  title?: string
}> = ({ color, initial, onDone, onSave, share, title: initialTitle }) => {
  const { digits, dir, t } = useI18n()
  const fmt = useDateFormat()
  // Every handwritten note has a title (it is how notes are found): a dated one until you name it.
  const [fallbackTitle] = useState(() => `${t('draw.title')} ${fmt.dateTime(new Date().toISOString())}`)
  const [title, setTitle] = useState(() => initialTitle?.trim() || fallbackTitle)
  const [strokes, setStrokes] = useState<Stroke[]>(initial?.strokes ?? [])
  const [height, setHeight] = useState(initial?.height ?? PAGE_HEIGHT)
  const [paper, setPaper] = useState<PaperKind>(initial?.paper ?? 'lined')
  const [noteColor, setNoteColor] = useState(color)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [tool, setToolState] = useState<Tool>('pen')
  const [penColor, setPenColor] = useState<string>(INK)
  const [markerColor, setMarkerColor] = useState<string>(MARKER_COLORS[0])
  const [penSize, setPenSize] = useState(PEN_SIZES[0]!)
  const [markerSize, setMarkerSize] = useState(MARKER_SIZES[1]!)
  const [fingerDraws, setFingerDraws] = useState(false)
  const [penSeen, setPenSeen] = useState(false)
  const [past, setPast] = useState<Stroke[][]>([])
  const [future, setFuture] = useState<Stroke[][]>([])
  const [view, setView] = useState({ h: 0, w: 0 })
  /** 1 = the paper fits the screen width (up to MAX_WIDTH). */
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(zoom)
  // Zoom lock (as in Samsung Notes): buttons, Ctrl+wheel and pinch stop zooming; panning stays.
  const [zoomLocked, setZoomLocked] = useState(false)
  const lockedRef = useRef(false)
  lockedRef.current = zoomLocked
  zoomRef.current = zoom
  const [selected, setSelected] = useState<Stroke[]>([])
  const [styleOpen, setStyleOpen] = useState(false)
  /** How far the selection is being dragged (null: not dragging). */
  const [drag, setDrag] = useState<null | Point>(null)
  const [hasClip, setHasClip] = useState(clipboard.length > 0)
  const [saveState, setSaveState] = useState<'error' | 'saved' | 'saving'>('saved')

  const scroller = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLDivElement>(null)
  const [pillHeight, setPillHeight] = useState(48)
  const sheet = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const base = useRef<HTMLCanvasElement>(null)
  const live = useRef<HTMLCanvasElement>(null)
  const strokesRef = useRef(strokes)
  strokesRef.current = strokes
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  /** Strokes left off the base canvas (the ones being moved, drawn on the live layer). */
  const hidden = useRef(new Set<Stroke>())

  const width = Math.min(view.w, MAX_WIDTH) * zoom
  const scale = width / PAGE_WIDTH
  // The paper is never shorter than the screen.
  const paperHeight = Math.max(height * scale, view.h)
  /** The drawing layer: screen-sized, it stays in view (sticky) while the paper scrolls under it. */
  const layerWidth = Math.min(width, view.w)

  const select = (list: Stroke[]) => {
    selectedRef.current = list
    setSelected(list)
    setStyleOpen(false)
  }
  const setTool = (next: Tool) => {
    setToolState(next)
    if (next !== 'select') select([])
  }

  // ---- Size of the visible area (the paper sits under the floating tools) ----
  useLayoutEffect(() => {
    const el = scroller.current
    const bar = pill.current
    if (!el || !bar) return
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(el)
      setView({ h: el.clientHeight, w: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) })
      setPillHeight(bar.offsetHeight)
    })
    ro.observe(el)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [])

  // ---- Drawing the committed strokes (only the part on screen; the canvas stays screen-sized) ----
  /** Where the drawing layer sits on the paper, in pixels. */
  const offsetXY = useCallback((): Point => {
    const sr = sheet.current?.getBoundingClientRect()
    const lr = layer.current?.getBoundingClientRect()
    return sr && lr ? [lr.left - sr.left, lr.top - sr.top] : [0, 0]
  }, [])
  const offset = useCallback(() => offsetXY()[1], [offsetXY])

  const inkColor = () => (sheet.current ? getComputedStyle(sheet.current).color : '#202124')

  const transform = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const dpr = window.devicePixelRatio || 1
      const [ox, oy] = offsetXY()
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -ox * dpr, -oy * dpr)
    },
    [offsetXY, scale],
  )

  const redraw = useCallback(() => {
    const canvas = base.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !scale) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    transform(ctx)
    const top = offset() / scale
    const bottom = top + view.h / scale
    const ink = inkColor()
    for (const s of strokesRef.current) {
      if (hidden.current.has(s)) continue
      const { box, path } = pathOf(s)
      if (box[1] < top || box[0] > bottom) continue
      paint(ctx, s, ink, path)
    }
  }, [offset, scale, transform, view.h])

  useLayoutEffect(() => {
    const dpr = window.devicePixelRatio || 1
    for (const c of [base.current, live.current]) {
      if (!c) continue
      c.width = Math.round(layerWidth * dpr)
      c.height = Math.round(view.h * dpr)
    }
    redraw()
  }, [layerWidth, view.h, redraw])

  // ---- Zoom (buttons, Ctrl+wheel / trackpad pinch, two-finger pinch) ----
  /** A paper point to keep under a screen point once the new zoom is laid out. */
  const anchor = useRef<null | { cx: number; cy: number; p: Point }>(null)
  const applyAnchor = useCallback(() => {
    const a = anchor.current
    const el = scroller.current
    const sr = sheet.current?.getBoundingClientRect()
    if (!a || !el || !sr) return
    anchor.current = null
    el.scrollLeft += sr.left + a.p[0] * scale - a.cx
    el.scrollTop += sr.top + a.p[1] * scale - a.cy
  }, [scale])
  useLayoutEffect(() => {
    applyAnchor()
    redraw()
  }, [zoom, applyAnchor, redraw])
  const zoomAt = (cx: number, cy: number, next: number) => {
    if (lockedRef.current) return
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next))
    const r = sheet.current?.getBoundingClientRect()
    if (!r) return
    anchor.current = { cx, cy, p: [(cx - r.left) / scale, (cy - r.top) / scale] }
    if (Math.abs(z - zoomRef.current) < 0.001) applyAnchor()
    else setZoom(z)
  }
  const zoomCenter = (next: number) => {
    const r = scroller.current!.getBoundingClientRect()
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, next)
  }
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault() // also keeps the browser's own page zoom off while locked
      zoomAt(e.clientX, e.clientY, zoomRef.current * Math.exp(-e.deltaY * 0.01))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  // Ink follows the paper color (dark paper → light ink).
  useEffect(() => redraw(), [strokes, noteColor, redraw])
  // …and the light/dark theme, when it is switched while the paper is open.
  useEffect(() => {
    const mo = new MutationObserver(() => requestAnimationFrame(redraw))
    mo.observe(document.documentElement, { attributeFilter: ['class', 'data-theme'], attributes: true })
    return () => mo.disconnect()
  }, [redraw])

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(redraw)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [redraw])

  // ---- History ----
  // Values are read now, not inside the updaters (those run later, after the ref has moved on).
  const commit = (next: Stroke[]) => {
    const before = strokesRef.current
    setPast((p) => [...p.slice(-99), before])
    setFuture([])
    strokesRef.current = next
    setStrokes(next)
  }
  const undo = () => {
    const prev = past.at(-1)
    if (!prev) return
    select([])
    const now = strokesRef.current
    setPast((p) => p.slice(0, -1))
    setFuture((f) => [...f, now])
    strokesRef.current = prev
    setStrokes(prev)
  }
  const redo = () => {
    const next = future.at(-1)
    if (!next) return
    select([])
    const now = strokesRef.current
    setFuture((f) => f.slice(0, -1))
    setPast((p) => [...p, now])
    strokesRef.current = next
    setStrokes(next)
  }

  /** Replaces strokes in place (same order), and selects the new ones. */
  const replaceSelected = (map: (s: Stroke) => Stroke) => {
    const olds = new Set(selectedRef.current)
    const fresh: Stroke[] = []
    commit(
      strokesRef.current.map((s) => {
        if (!olds.has(s)) return s
        const n = map(s)
        fresh.push(n)
        return n
      }),
    )
    selectedRef.current = fresh
    setSelected(fresh)
  }

  // ---- Selection actions ----
  const removeSelected = () => {
    const gone = new Set(selectedRef.current)
    if (!gone.size) return
    commit(strokesRef.current.filter((s) => !gone.has(s)))
    select([])
  }
  const copySelected = () => {
    clipboard = selectedRef.current.map((s) => ({ ...s, points: [...s.points] }))
    setHasClip(clipboard.length > 0)
  }
  const cutSelected = () => {
    copySelected()
    removeSelected()
  }
  const paste = () => {
    const box = boxOf(clipboard)
    if (!box) return
    const top = offset() / scale
    const bottom = top + view.h / scale
    // Next to the originals when they are on screen, else at the top of what is shown.
    const onScreen = box.y0 >= top && box.y1 <= bottom
    const dx = onScreen ? 30 : 0
    const dy = onScreen ? 30 : top + 40 - box.y0
    const pasted = clipboard.map((s) => moved(s, dx, dy))
    commit([...strokesRef.current, ...pasted])
    setToolState('select')
    select(pasted)
  }
  const styleSelected = (patch: { color?: string; sizeIndex?: number }) =>
    replaceSelected((s) => ({
      ...s,
      ...(patch.color ? { color: patch.color } : {}),
      ...(patch.sizeIndex !== undefined ? { size: (s.tool === 'marker' ? MARKER_SIZES : PEN_SIZES)[patch.sizeIndex]! } : {}),
    }))

  const current = (): Drawing | null => (strokesRef.current.length ? { height, paper, strokes: strokesRef.current, v: 1 } : null)
  const result = (): PadResult => ({ color: noteColor, drawing: current(), title: title.trim() || fallbackTitle })
  const finish = () => onDone(result())
  const saveAs = async (format: ExportFormat) => {
    const drawing = current()
    if (!drawing) return
    try {
      await exportDrawing(format, { dir, drawing, paperColor: NOTE_PALETTE[noteColor]?.[0] || '#ffffff', title: title.trim() || fallbackTitle })
    } catch {
      toast.error(t('common.error'))
    }
  }
  // Back (browser, phone gesture, the back button) saves and returns to where you were.
  useHistoryLayer('tbPad', true, () => finish())

  // Autosave, a moment after the last change (as on a whiteboard).
  const firstSave = useRef(true)
  const saveRef = useRef(onSave)
  saveRef.current = onSave
  useEffect(() => {
    if (firstSave.current) {
      firstSave.current = false
      return
    }
    if (!saveRef.current) return
    setSaveState('saving')
    const drawing = strokes.length ? { height, paper, strokes, v: 1 as const } : null
    const named = title.trim() || fallbackTitle
    let stale = false
    const timer = setTimeout(async () => {
      const ok = await saveRef.current!({ color: noteColor, drawing, title: named }).catch(() => false)
      if (!stale) setSaveState(ok ? 'saved' : 'error')
    }, 800)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [strokes, paper, height, noteColor, title]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Keys belong to a dialog or menu opened over the paper (share, save as) or to a text field.
      if (document.querySelector('[role=dialog][data-state=open]:not([data-pad]), [role=menu][data-state=open]')) return
      if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable=true]')) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (paletteOpen) setPaletteOpen(false)
        else if (selectedRef.current.length) select([])
        else window.history.back()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRef.current.length) {
        e.preventDefault()
        removeSelected()
      } else if (mod && key === 'c' && selectedRef.current.length) {
        e.preventDefault()
        copySelected()
      } else if (mod && key === 'x' && selectedRef.current.length) {
        e.preventDefault()
        cutSelected()
      } else if (mod && key === 'v' && clipboard.length) {
        e.preventDefault()
        paste()
      } else if (mod && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (mod && key === 'y') {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  // The page behind does not scroll while the paper is open.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => void (document.body.style.overflow = prev)
  }, [])

  // ---- Pointer input ----
  const gesture = useRef<
    | null
    | { before: Stroke[]; erased: Set<Stroke>; id: number; kind: 'erase'; last: Point }
    | { id: number; kind: 'draw'; pen: boolean; stroke: Stroke }
    | { id: number; kind: 'lasso'; points: Point[] }
    | { id: number; kind: 'line'; stroke: Stroke; x0: number; y: number }
    | { d: Point; id: number; kind: 'move'; start: Point }
    | { id: number; kind: 'scroll'; x: number; y: number }
    | { d0: number; id: number; ids: [number, number]; kind: 'pinch'; p0: Point; z0: number }
  >(null)
  /** Fingers on the paper, for pinch zoom. */
  const touches = useRef(new Map<number, Point>())
  const pinchFrame = () => {
    const [a, b] = [...touches.current.values()]
    return { d: Math.hypot(a![0] - b![0], a![1] - b![1]) || 1, mid: [(a![0] + b![0]) / 2, (a![1] + b![1]) / 2] as Point }
  }
  const frame = useRef(0)

  const toPage = (e: { clientX: number; clientY: number }): Point => {
    const r = sheet.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]
  }

  const drawLive = () => {
    frame.current = 0
    const g = gesture.current
    const canvas = live.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!g) return
    transform(ctx)
    const ink = inkColor()
    if (g.kind === 'draw') paint(ctx, g.stroke, ink, new Path2D(outlinePath(outline(g.stroke, false))))
    else if (g.kind === 'line') paint(ctx, g.stroke, ink, new Path2D(strokePath(g.stroke)))
    else if (g.kind === 'move') {
      ctx.translate(g.d[0], g.d[1])
      for (const s of selectedRef.current) paint(ctx, s, ink, pathOf(s).path)
    } else if (g.kind === 'lasso' && g.points.length > 1) {
      ctx.globalAlpha = 0.8
      ctx.strokeStyle = ink
      ctx.lineWidth = 1.5 / scale
      ctx.setLineDash([6 / scale, 5 / scale])
      ctx.beginPath()
      g.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.closePath()
      ctx.stroke()
    }
  }
  const scheduleLive = () => {
    if (!frame.current) frame.current = requestAnimationFrame(drawLive)
  }

  const eraseAlong = (g: { erased: Set<Stroke>; last: Point }, to: Point) => {
    const [ax, ay] = g.last
    const [bx, by] = to
    const hit = strokesRef.current.filter((s) => {
      if (g.erased.has(s)) return false
      const r = ERASER_RADIUS + s.size / 2
      for (let i = 0; i + 1 < s.points.length; i += 3) if (segDist(s.points[i]!, s.points[i + 1]!, ax, ay, bx, by) <= r) return true
      return false
    })
    g.last = to
    if (!hit.length) return
    hit.forEach((s) => g.erased.add(s))
    strokesRef.current = strokesRef.current.filter((s) => !g.erased.has(s))
    setStrokes(strokesRef.current)
  }

  /** Strokes inside the lasso (most of their points), or the stroke under a tap. */
  const lassoPick = (poly: Point[]): Stroke[] => {
    const xs = poly.map((p) => p[0])
    const ys = poly.map((p) => p[1])
    const tap = Math.max(...xs) - Math.min(...xs) < 8 && Math.max(...ys) - Math.min(...ys) < 8
    if (tap) {
      const [x, y] = poly[0]!
      const hit = [...strokesRef.current].reverse().find((s) => {
        for (let i = 0; i + 1 < s.points.length; i += 3) if (Math.hypot(s.points[i]! - x, s.points[i + 1]! - y) <= s.size / 2 + 10) return true
        return false
      })
      return hit ? [hit] : []
    }
    return strokesRef.current.filter((s) => {
      let inside = 0
      const n = s.points.length / 3
      for (let i = 0; i + 1 < s.points.length; i += 3) if (inPolygon(s.points[i]!, s.points[i + 1]!, poly)) inside++
      return inside / n >= 0.5
    })
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && !(e.pointerType === 'pen' && (e.button === 2 || e.button === 5))) return
    setPaletteOpen(false)
    const isPen = e.pointerType === 'pen'
    if (isPen && !penSeen) setPenSeen(true)
    if (e.pointerType === 'touch') touches.current.set(e.pointerId, [e.clientX, e.clientY])
    const current = gesture.current
    // Two fingers: pinch to zoom (and pan), dropping what the first finger had started.
    if (e.pointerType === 'touch' && touches.current.size === 2 && (!current || current.kind === 'scroll' || (current.kind === 'draw' && !current.pen) || current.kind === 'lasso' || current.kind === 'line')) {
      gesture.current = null
      scheduleLive()
      const { d, mid } = pinchFrame()
      const r = sheet.current!.getBoundingClientRect()
      const ids = [...touches.current.keys()] as [number, number]
      gesture.current = { d0: d, id: e.pointerId, ids, kind: 'pinch', p0: [(mid[0] - r.left) / scale, (mid[1] - r.top) / scale], z0: zoomRef.current }
      return
    }
    // Palm rejection: a hand resting on the screen never interrupts the pen.
    if (current && (current.kind === 'draw' ? current.pen : true) && !isPen) return
    if ((current?.kind === 'scroll' || current?.kind === 'pinch') && isPen) gesture.current = null
    else if (current) return
    // Once a pen is known, fingers move the page (unless finger drawing is on).
    if (e.pointerType === 'touch' && penSeen && !fingerDraws) {
      gesture.current = { id: e.pointerId, kind: 'scroll', x: e.clientX, y: e.clientY }
      return
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {} // the pointer may already be gone
    const p = toPage(e)
    // The pen's eraser end or its side button erases.
    const erasing = tool === 'eraser' || (isPen && ((e.buttons & 32) !== 0 || (e.buttons & 2) !== 0))
    if (erasing) {
      select([])
      const g = { before: strokesRef.current, erased: new Set<Stroke>(), id: e.pointerId, kind: 'erase' as const, last: p }
      gesture.current = g
      eraseAlong(g, p)
      return
    }
    if (tool === 'select') {
      const box = boxOf(selectedRef.current)
      // Inside the selection: drag it; elsewhere: a new lasso.
      if (box && p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1) {
        gesture.current = { d: [0, 0], id: e.pointerId, kind: 'move', start: p }
        hidden.current = new Set(selectedRef.current)
        setStyleOpen(false)
        setDrag([0, 0])
        redraw()
      } else {
        select([])
        gesture.current = { id: e.pointerId, kind: 'lasso', points: [p] }
      }
      scheduleLive()
      return
    }
    if (tool === 'line') {
      gesture.current = { id: e.pointerId, kind: 'line', stroke: lineStroke(p[0], p[0] + 0.1, p[1], penColor, penSize), x0: p[0], y: p[1] }
      scheduleLive()
      return
    }
    const marker = tool === 'marker'
    gesture.current = {
      id: e.pointerId,
      kind: 'draw',
      pen: isPen,
      stroke: { color: marker ? markerColor : penColor, points: [p[0], p[1], isPen ? e.pressure || 0.5 : 0.5], size: marker ? markerSize : penSize, tool: marker ? 'marker' : 'pen' },
    }
    scheduleLive()
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY])
    const g = gesture.current
    if (g?.kind === 'pinch') {
      if (!g.ids.includes(e.pointerId) || touches.current.size < 2) return
      const { d, mid } = pinchFrame()
      anchor.current = { cx: mid[0], cy: mid[1], p: g.p0 }
      const z = lockedRef.current ? zoomRef.current : Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (g.z0 * d) / g.d0))
      if (Math.abs(z - zoomRef.current) < 0.001) applyAnchor()
      else setZoom(z)
      return
    }
    if (!g || g.id !== e.pointerId) return
    if (g.kind === 'scroll') {
      scroller.current!.scrollLeft -= e.clientX - g.x
      scroller.current!.scrollTop -= e.clientY - g.y
      g.x = e.clientX
      g.y = e.clientY
      return
    }
    // Every sample since the last frame, for smooth fast strokes.
    const events = (e.nativeEvent.getCoalescedEvents?.() ?? []).length ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent]
    for (const ev of events) {
      const p = toPage(ev)
      if (g.kind === 'erase') eraseAlong(g, p)
      else if (g.kind === 'draw') g.stroke.points.push(p[0], p[1], g.pen ? ev.pressure || 0.5 : 0.5)
      else if (g.kind === 'lasso') g.points.push(p)
    }
    const p = toPage(e)
    if (g.kind === 'line') g.stroke = lineStroke(g.x0, Math.min(PAGE_WIDTH, Math.max(0, p[0])), g.y, penColor, penSize)
    else if (g.kind === 'move') {
      g.d = [p[0] - g.start[0], p[1] - g.start[1]]
      setDrag(g.d)
    }
    if (g.kind !== 'erase') scheduleLive()
  }

  const onPointerUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId)
    const g = gesture.current
    if (g?.kind === 'pinch') {
      if (g.ids.includes(e.pointerId)) gesture.current = null
      return
    }
    if (!g || g.id !== e.pointerId) return
    gesture.current = null
    if (g.kind === 'erase') {
      if (g.erased.size) {
        // One undo step for the whole eraser gesture.
        const before = g.before
        setPast((p) => [...p.slice(-99), before])
        setFuture([])
      }
      return
    }
    if (g.kind === 'scroll') return
    if (g.kind === 'lasso') {
      select(lassoPick(g.points))
      scheduleLive()
      return
    }
    if (g.kind === 'move') {
      hidden.current = new Set()
      setDrag(null)
      if (Math.hypot(g.d[0], g.d[1]) > 1) replaceSelected((s) => moved(s, g.d[0], g.d[1]))
      else redraw()
      scheduleLive()
      return
    }
    const s = g.stroke
    if (g.kind === 'line' && Math.abs(s.points.at(-3)! - s.points[0]!) < 4) return scheduleLive()
    // A tap leaves a dot.
    if (s.points.length === 3) s.points.push(s.points[0]! + 0.1, s.points[1]!, s.points[2]!)
    commit([...strokesRef.current, s])
    // Write near the end of the paper and it grows by a page.
    let maxY = 0
    for (let i = 1; i < s.points.length; i += 3) maxY = Math.max(maxY, s.points[i]!)
    if (maxY > height - PAGE_HEIGHT * 0.25 && height < MAX_HEIGHT) setHeight((h) => Math.min(MAX_HEIGHT, h + PAGE_HEIGHT))
    // The finished stroke goes onto the base canvas; the live layer is cleared.
    const ctx = base.current?.getContext('2d')
    if (ctx) {
      transform(ctx)
      paint(ctx, s, inkColor(), pathOf(s).path)
    }
    scheduleLive()
  }

  // ---- Toolbar ----
  const btn = 'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-muted disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent'
  const on = 'bg-primary/15 text-primary hover:bg-primary/20'
  const sep = <span className="mx-1 h-6 w-px shrink-0 bg-current opacity-15" />
  /** A divider that phones drop, to keep the bar on one row. */
  const sepWide = <span className="mx-1 h-6 w-px shrink-0 bg-current opacity-15 max-sm:hidden" />
  const zoomControls = (
    <>
      <button aria-label={t('draw.zoomOut')} className={btn} disabled={zoomLocked || zoom <= MIN_ZOOM} onClick={() => zoomCenter(zoom / 1.25)} title={t('draw.zoomOut')} type="button">
        <ZoomOut aria-hidden className="size-[18px]" />
      </button>
      <button className="h-9 min-w-12 shrink-0 cursor-pointer rounded-lg px-1 text-xs font-medium tabular-nums hover:bg-muted disabled:cursor-default disabled:opacity-50" disabled={zoomLocked} onClick={() => zoomCenter(1)} title={t('draw.zoomReset')} type="button">
        {digits(String(Math.round(zoom * 100)))}{dir === 'rtl' ? '٪' : '%'}
      </button>
      <button aria-label={t('draw.zoomIn')} className={btn} disabled={zoomLocked || zoom >= MAX_ZOOM} onClick={() => zoomCenter(zoom * 1.25)} title={t('draw.zoomIn')} type="button">
        <ZoomIn aria-hidden className="size-[18px]" />
      </button>
      <button
        aria-label={t(zoomLocked ? 'draw.zoomUnlock' : 'draw.zoomLock')}
        aria-pressed={zoomLocked}
        className={cn(btn, zoomLocked && 'bg-primary/15 text-primary')}
        onClick={() => setZoomLocked((v) => !v)}
        title={t(zoomLocked ? 'draw.zoomUnlock' : 'draw.zoomLock')}
        type="button"
      >
        {zoomLocked ? <Lock aria-hidden className="size-[18px]" /> : <LockOpen aria-hidden className="size-[18px]" />}
      </button>
    </>
  )
  const marker = tool === 'marker'
  const inks = tool === 'pen' || tool === 'marker' || tool === 'line'
  const colors = marker ? MARKER_COLORS : PEN_COLORS
  const activeColor = marker ? markerColor : penColor
  const sizes = marker ? MARKER_SIZES : PEN_SIZES
  const activeSize = marker ? markerSize : penSize
  const papers: { icon: typeof Square; kind: PaperKind; label: string }[] = [
    { icon: Square, kind: 'plain', label: t('draw.paper.plain') },
    { icon: StretchHorizontal, kind: 'lined', label: t('draw.paper.lined') },
    { icon: Grid3x3, kind: 'grid', label: t('draw.paper.grid') },
  ]
  const tools: { icon: typeof Square; label: string; tool: Tool }[] = [
    { icon: PenLine, label: t('draw.pen'), tool: 'pen' },
    { icon: Highlighter, label: t('draw.marker'), tool: 'marker' },
    { icon: Minus, label: t('draw.line'), tool: 'line' },
    { icon: Eraser, label: t('draw.eraser'), tool: 'eraser' },
    { icon: Lasso, label: t('draw.select'), tool: 'select' },
  ]

  const swatch = (c: string, active: boolean, onPick: () => void) => (
    <button
      aria-label={c === INK ? t('draw.ink') : c}
      aria-pressed={active}
      className={cn('grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-2', active ? 'border-current' : 'border-transparent')}
      key={c}
      onClick={onPick}
      type="button"
    >
      <span className="size-5 rounded-full border border-black/10" style={{ background: c === INK ? 'currentColor' : c }} />
    </button>
  )
  const sizeButton = (i: number, active: boolean, onPick: () => void) => (
    <button aria-label={`${t('draw.size')} ${i + 1}`} aria-pressed={active} className={cn(btn, 'size-8', active && on)} key={i} onClick={onPick} title={t('draw.size')} type="button">
      <span className="rounded-full bg-current" style={{ height: 4 + i * 4, width: 4 + i * 4 }} />
    </button>
  )

  const rule = RULE * scale
  const lineColor = 'color-mix(in srgb, currentColor 14%, transparent)'
  const paperBackground =
    paper === 'lined'
      ? { backgroundImage: `linear-gradient(to bottom, transparent ${rule - 1}px, ${lineColor} ${rule - 1}px)`, backgroundSize: `100% ${rule}px` }
      : paper === 'grid'
        ? {
            backgroundImage: `linear-gradient(to bottom, transparent ${rule - 1}px, ${lineColor} ${rule - 1}px), linear-gradient(to right, transparent ${rule - 1}px, ${lineColor} ${rule - 1}px)`,
            backgroundSize: `${rule}px ${rule}px`,
          }
        : {}

  // The selection frame and its little toolbar, in paper pixels (they scroll with the paper).
  const selBox = boxOf(selected)
  const frameBox = selBox && {
    height: (selBox.y1 - selBox.y0) * scale,
    left: (selBox.x0 + (drag?.[0] ?? 0)) * scale,
    top: (selBox.y0 + (drag?.[1] ?? 0)) * scale,
    width: (selBox.x1 - selBox.x0) * scale,
  }
  const sameColor = selected.length && selected.every((s) => s.color === selected[0]!.color) ? selected[0]!.color : null
  const sameSize = selected.length && selected.every((s) => s.size === selected[0]!.size) ? selected[0]!.size : null
  const chipBtn = 'flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm hover:bg-black/10 dark:hover:bg-white/10'

  const saveIcon =
    saveState === 'saving' ? (
      <Loader2 aria-hidden className="size-3.5 animate-spin" />
    ) : saveState === 'error' ? (
      <CloudOff aria-hidden className="size-3.5 text-destructive" />
    ) : (
      <Check aria-hidden className="size-3.5 text-emerald-500" />
    )

  return createPortal(
    // Full screen over the app: the paper, and one floating toolbar over it (save, title, share, tools).
    <div aria-label={title || t('draw.title')} aria-modal className="fixed inset-0 z-50 bg-background text-foreground" data-pad data-state="open" dir={dir} role="dialog">
      <div className="relative size-full">
        <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex justify-center px-2">
          {/* One row, as on a mind map or whiteboard: the tools in use; the rest is under "more". */}
          <div className="pointer-events-auto flex max-w-full flex-nowrap items-center gap-0.5 rounded-xl border bg-popover p-1 text-popover-foreground shadow-md" ref={pill} role="toolbar">
            <button
              aria-label={t('draw.back')}
              className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-primary text-primary-foreground shadow-xs transition hover:bg-primary/90"
              onClick={() => window.history.back()}
              title={onSave ? `${t('draw.back')} — ${t(`whiteboard.save.${saveState}`)}` : t('draw.back')}
              type="button"
            >
              {dir === 'rtl' ? <ArrowRight aria-hidden className="size-[18px]" /> : <ArrowLeft aria-hidden className="size-[18px]" />}
              {/* Autosave state, as a dot on the button: amber saving, red failed. */}
              {onSave && saveState !== 'saved' && (
                <span aria-hidden className={cn('absolute -end-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-popover', saveState === 'saving' ? 'animate-pulse bg-amber-400' : 'bg-destructive')} />
              )}
            </button>
            <span className="sr-only" role="status">
              {onSave ? t(`whiteboard.save.${saveState}`) : ''}
            </span>
            {sepWide}
            {/* Undo sits left of redo in both directions, as their arrows point. */}
            <div className="flex gap-0.5" dir="ltr">
              <button aria-label={t('draw.undo')} className={btn} disabled={!past.length} onClick={undo} title={t('draw.undo')} type="button">
                <Undo2 aria-hidden className="size-[18px]" />
              </button>
              <button aria-label={t('draw.redo')} className={btn} disabled={!future.length} onClick={redo} title={t('draw.redo')} type="button">
                <Redo2 aria-hidden className="size-[18px]" />
              </button>
            </div>
            {sepWide}
            {tools.map((x) => (
              <button
                aria-label={x.label}
                aria-pressed={tool === x.tool}
                // The straight line is under "more" on phones, where the bar has room for four.
                className={cn(btn, tool === x.tool && on, x.tool === 'line' && tool !== 'line' && 'max-sm:hidden')}
                key={x.tool}
                onClick={() => setTool(x.tool)}
                title={x.label}
                type="button"
              >
                <x.icon aria-hidden className="size-[18px]" />
              </button>
            ))}
            {/* Colour and thickness of the pen, marker or line: one button, like a whiteboard's palette. */}
            <Popover>
              <PopoverTrigger asChild>
                <button aria-label={t('draw.style')} className={btn} disabled={!inks} title={t('draw.style')} type="button">
                  <span className="grid size-6 place-items-center rounded-full border border-black/10" style={{ background: inks ? (activeColor === INK ? 'currentColor' : activeColor) : undefined }}>
                    {!inks && <Palette aria-hidden className="size-4" />}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="center" className="flex w-auto flex-col gap-2 p-2" dir={dir}>
                <div className="flex items-center gap-0.5">{colors.map((c) => swatch(c, activeColor === c, () => (marker ? setMarkerColor(c) : setPenColor(c))))}</div>
                <div className="flex items-center gap-0.5 border-t pt-2">{sizes.map((sz, i) => sizeButton(i, activeSize === sz, () => (marker ? setMarkerSize(sz) : setPenSize(sz))))}</div>
              </PopoverContent>
            </Popover>
            {hasClip && (
              <button aria-label={t('draw.paste')} className={cn(btn, 'max-sm:hidden')} onClick={paste} title={t('draw.paste')} type="button">
                <ClipboardPaste aria-hidden className="size-[18px]" />
              </button>
            )}
            {/* Zoom on the bar from `sm` up; phones pinch (and have it under "more"). */}
            <div className="hidden items-center gap-0.5 sm:flex">
              {sep}
              {zoomControls}
            </div>
            {share && <div className="hidden sm:contents">{sep}{share}</div>}
            <Popover onOpenChange={setPaletteOpen} open={paletteOpen}>
              <PopoverTrigger asChild>
                <button aria-label={t('whiteboard.more')} className={cn(btn, paletteOpen && on)} title={t('whiteboard.more')} type="button">
                  <EllipsisVertical aria-hidden className="size-[18px]" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="flex w-72 max-w-[calc(100vw-1rem)] flex-col gap-3 p-3" dir={dir} onOpenAutoFocus={(e) => e.preventDefault()}>
                <input
                  aria-label={t('note.title')}
                  className="h-9 w-full min-w-0 rounded-lg border bg-transparent px-2 text-sm font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground focus:border-primary"
                  dir="auto"
                  maxLength={1000}
                  onBlur={() => !title.trim() && setTitle(fallbackTitle)}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  placeholder={t('note.title')}
                  value={title}
                />
                <div className="flex flex-wrap items-center gap-0.5">
                  {share && <span className="contents sm:hidden">{share}</span>}
                  <button aria-label={t('draw.line')} aria-pressed={tool === 'line'} className={cn(btn, tool === 'line' && on, 'sm:hidden')} onClick={() => setTool('line')} title={t('draw.line')} type="button">
                    <Minus aria-hidden className="size-[18px]" />
                  </button>
                  {hasClip && (
                    <button aria-label={t('draw.paste')} className={cn(btn, 'sm:hidden')} onClick={paste} title={t('draw.paste')} type="button">
                      <ClipboardPaste aria-hidden className="size-[18px]" />
                    </button>
                  )}
                  {penSeen && (
                    <button
                      aria-label={t('draw.fingerDraws')}
                      aria-pressed={fingerDraws}
                      className={cn(btn, fingerDraws && on)}
                      onClick={() => setFingerDraws((v) => !v)}
                      title={`${t('draw.fingerDraws')} — ${t('draw.fingerHint')}`}
                      type="button"
                    >
                      <Hand aria-hidden className="size-[18px]" />
                    </button>
                  )}
                  <button
                    aria-label={t('draw.clear')}
                    className={cn(btn, 'hover:bg-destructive/10 hover:text-destructive')}
                    disabled={!strokes.length}
                    onClick={() => (select([]), commit([]))}
                    title={t('draw.clear')}
                    type="button"
                  >
                    <Trash2 aria-hidden className="size-[18px]" />
                  </button>
                </div>
                <div className="flex items-center gap-0.5 sm:hidden">{zoomControls}</div>
                <div className="flex flex-col gap-1.5 border-t pt-3">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Save aria-hidden className="size-3.5" />
                    {t('draw.saveAs')}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {EXPORT_FORMATS.map((f) => (
                      <button
                        className="h-8 cursor-pointer truncate rounded-lg border px-2 text-xs font-medium transition hover:bg-muted disabled:cursor-default disabled:opacity-40"
                        disabled={!strokes.length}
                        key={f}
                        onClick={() => void saveAs(f)}
                        type="button"
                      >
                        {t(`draw.saveAs.${f}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 border-t pt-3">
                  <span className="text-xs font-medium text-muted-foreground">{t('draw.paper')}</span>
                  <div className="flex items-center gap-0.5">
                    {papers.map((p) => (
                      <button aria-label={p.label} aria-pressed={paper === p.kind} className={cn(btn, paper === p.kind && on)} key={p.kind} onClick={() => setPaper(p.kind)} title={`${t('draw.paper')}: ${p.label}`} type="button">
                        <p.icon aria-hidden className="size-[18px]" />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 border-t pt-3">
                  <span className="text-xs font-medium text-muted-foreground">{t('keep.background')}</span>
                  <div className="grid w-max grid-cols-6 gap-1">
                    {Object.entries(NOTE_PALETTE).map(([key, [light, dark]]) => (
                      <button
                        aria-label={t(COLOR_NAMES[key]!)}
                        className={cn(
                          'relative grid size-8 cursor-pointer place-items-center rounded-full border-2 transition hover:border-foreground/70',
                          noteColor === key ? 'border-foreground' : key === 'default' ? 'border-border' : 'border-transparent',
                        )}
                        key={key}
                        onClick={() => setNoteColor(key)}
                        style={key === 'default' ? undefined : ({ '--kl': light, '--kd': dark } as React.CSSProperties)}
                        title={t(COLOR_NAMES[key]!)}
                        type="button"
                      >
                        <span className={cn('absolute inset-0.5 rounded-full', key !== 'default' && 'keep-swatch')} />
                        {key === 'default' && <Droplet aria-hidden className="relative size-4 opacity-70" />}
                        {noteColor === key && <Check aria-hidden className="absolute -end-1 -top-1 size-3.5 rounded-full bg-foreground p-0.5 text-background" />}
                      </button>
                    ))}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

      <div className="absolute inset-0 overflow-auto overscroll-contain bg-muted/50" dir="ltr" ref={scroller} style={{ paddingBottom: 24, paddingTop: pillHeight + 16 }}>
        {width > 0 && (
          <div className="keep-note relative mx-auto border-0 shadow-[0_0_0_1px_rgba(0,0,0,.08)]" ref={sheet} style={{ ...noteStyle(noteColor), height: paperHeight, width, ...paperBackground }}>
            <div
              className={cn('sticky top-0 left-0', tool === 'eraser' ? 'cursor-cell' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair')}
              onContextMenu={(e) => e.preventDefault()}
              onLostPointerCapture={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              ref={layer}
              style={{ height: view.h, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', width: layerWidth }}
            >
              <canvas className="absolute inset-0 size-full" ref={base} />
              <canvas className="absolute inset-0 size-full" ref={live} />
            </div>
            {frameBox && (
              <>
                <div
                  aria-hidden
                  className="pointer-events-none absolute z-10 rounded-sm border-2 border-dashed border-foreground/60 bg-foreground/5"
                  style={{ height: frameBox.height, left: frameBox.left, top: frameBox.top, width: frameBox.width }}
                />
                {!drag && (
                  <div
                    className="absolute z-20 flex w-max flex-col gap-1 rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
                    dir={dir}
                    style={{
                      left: Math.max(4, Math.min(frameBox.left, width - 300)),
                      // Above the selection, or below it when there is no room above.
                      ...(frameBox.top > (styleOpen ? 150 : 56) + (scroller.current?.scrollTop ?? 0) - (sheet.current?.offsetTop ?? 0) + pillHeight
                        ? { bottom: paperHeight - frameBox.top + 8 }
                        : { top: frameBox.top + frameBox.height + 8 }),
                    }}
                  >
                    <div className="flex items-center gap-0.5">
                      <button className={chipBtn} onClick={cutSelected} type="button">
                        <Scissors aria-hidden className="size-4" />
                        {t('draw.cut')}
                      </button>
                      <button className={chipBtn} onClick={copySelected} type="button">
                        <Copy aria-hidden className="size-4" />
                        {t('draw.copy')}
                      </button>
                      <button className={chipBtn} onClick={removeSelected} type="button">
                        <Trash2 aria-hidden className="size-4" />
                        {t('draw.delete')}
                      </button>
                      <button aria-expanded={styleOpen} className={cn(chipBtn, styleOpen && on)} onClick={() => setStyleOpen((v) => !v)} type="button">
                        <Paintbrush aria-hidden className="size-4" />
                        {t('draw.style')}
                      </button>
                    </div>
                    {styleOpen && (
                      <div className="flex flex-col gap-1 border-t px-1 pt-1">
                        <div className="flex flex-wrap items-center gap-0.5">
                          {[...PEN_COLORS, ...MARKER_COLORS].map((c) => swatch(c, sameColor === c, () => styleSelected({ color: c })))}
                        </div>
                        <div className="flex items-center gap-0.5">
                          {PEN_SIZES.map((s, i) =>
                            sizeButton(i, sameSize !== null && (sameSize === s || sameSize === MARKER_SIZES[i]), () => styleSelected({ sizeIndex: i })),
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      </div>
    </div>,
    document.body,
  )
}
