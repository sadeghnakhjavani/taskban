'use client'

import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import {
  ArrowUpRight,
  Circle,
  Diamond,
  Eraser,
  Frame,
  Hand,
  Image as ImageIcon,
  Lock,
  Minus,
  MousePointer2,
  Pencil,
  Redo2,
  Save,
  Square,
  Trash2,
  Type,
  Undo2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import React from 'react'

import { ColorMenu } from '@/app/(app)/(workspace)/notes/NoteToolbar'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export type ToolState = { empty: boolean; locked: boolean; type: string; zoom: number }

/** Excalidraw's own tools, with its number / letter shortcuts for the tooltips. */
const TOOLS = [
  { icon: Hand, key: 'H', type: 'hand' },
  { icon: MousePointer2, key: '1', type: 'selection' },
  { icon: Square, key: '2', type: 'rectangle' },
  { icon: Diamond, key: '3', type: 'diamond' },
  { icon: Circle, key: '4', type: 'ellipse' },
  { icon: ArrowUpRight, key: '5', type: 'arrow' },
  { icon: Minus, key: '6', type: 'line' },
  { icon: Pencil, key: '7', type: 'freedraw' },
  { icon: Type, key: '8', type: 'text' },
  { icon: ImageIcon, key: '9', type: 'image' },
  { icon: Eraser, key: '0', type: 'eraser' },
  { icon: Frame, key: 'F', type: 'frame' },
  { icon: Wand2, key: 'K', type: 'laser' },
] as const

const btn = 'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-muted'
const on = 'bg-primary/15 text-primary hover:bg-primary/20'
const sep = <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />

/**
 * The drawing half of the board's toolbar. Tools go through the Excalidraw API; undo and
 * zoom have no API, so they drive Excalidraw's own (hidden) controls.
 */
export const BoardTools: React.FC<
  ToolState & {
    api: React.RefObject<ExcalidrawImperativeAPI | null>
    canEdit: boolean
    color: string
    onClear: () => void
    onColor: (color: string) => void // eslint-disable-line no-unused-vars
    onExport: () => void
    root: React.RefObject<HTMLDivElement | null>
  }
> = ({ api, canEdit, color, empty, locked, onClear, onColor, onExport, root, type, zoom }) => {
  const { digits, dir, t } = useI18n()
  const press = (selector: string) => root.current?.querySelector<HTMLButtonElement>(selector)?.click()
  /** Keyboard shortcuts work only while focus is inside the canvas. */
  const refocus = () => root.current?.querySelector<HTMLElement>('.excalidraw')?.focus()
  const pick = (next: (typeof TOOLS)[number]['type'], keep = locked) => {
    api.current?.setActiveTool({ locked: keep, type: next })
    refocus()
  }

  return (
    <>
      <button aria-label={t('whiteboard.tool.export')} className={btn} onClick={onExport} title={t('whiteboard.tool.export')} type="button">
        <Save aria-hidden className="size-[18px]" />
      </button>
      {canEdit && (
        <>
          {sep}
          {/* Undo sits left of redo in both directions, as their arrows point. */}
          <div className="flex gap-0.5" dir="ltr">
            <button className={btn} onClick={() => press('[data-testid="button-undo"]')} title={t('draw.undo')} type="button">
              <Undo2 aria-hidden className="size-[18px]" />
            </button>
            <button className={btn} onClick={() => press('[data-testid="button-redo"]')} title={t('draw.redo')} type="button">
              <Redo2 aria-hidden className="size-[18px]" />
            </button>
          </div>
          {sep}
          <button
            aria-pressed={locked}
            className={cn(btn, locked && on)}
            onClick={() => {
              api.current?.setActiveTool({ locked: !locked, type: type as 'selection' })
              refocus()
            }}
            title={`${t('whiteboard.tool.lock')} — Q`}
            type="button"
          >
            <Lock aria-hidden className="size-[18px]" />
          </button>
          {TOOLS.map((x) => (
            <button
              aria-label={t(`whiteboard.tool.${x.type}`)}
              aria-pressed={type === x.type}
              className={cn(btn, type === x.type && on)}
              key={x.type}
              onClick={() => pick(x.type)}
              title={`${t(`whiteboard.tool.${x.type}`)} — ${x.key}`}
              type="button"
            >
              <x.icon aria-hidden className="size-[18px]" />
            </button>
          ))}
          {sep}
          <ColorMenu className={btn} onColor={onColor} value={color} />
        </>
      )}
      {/* On phones Excalidraw has no zoom buttons to drive: pinch zooms. */}
      <div className="hidden items-center gap-0.5 sm:flex">
        {sep}
        <button className={btn} onClick={() => press('.zoom-out-button')} title={t('draw.zoomOut')} type="button">
          <ZoomOut aria-hidden className="size-[18px]" />
        </button>
        <button
          className="h-9 min-w-12 shrink-0 cursor-pointer rounded-lg px-1 text-xs font-medium tabular-nums hover:bg-muted"
          onClick={() => press('.reset-zoom-button')}
          title={t('draw.zoomReset')}
          type="button"
        >
          {digits(String(Math.round(zoom * 100)))}
          {dir === 'rtl' ? '٪' : '%'}
        </button>
        <button className={btn} onClick={() => press('.zoom-in-button')} title={t('draw.zoomIn')} type="button">
          <ZoomIn aria-hidden className="size-[18px]" />
        </button>
      </div>
      {canEdit && (
        <>
          {sep}
          <button className={cn(btn, 'disabled:cursor-default disabled:opacity-40')} disabled={empty} onClick={onClear} title={t('draw.clear')} type="button">
            <Trash2 aria-hidden className="size-[18px]" />
          </button>
        </>
      )}
    </>
  )
}
