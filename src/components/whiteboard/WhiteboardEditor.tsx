'use client'

import '@excalidraw/excalidraw/index.css'
import './whiteboard.css'

import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from '@excalidraw/excalidraw/types'
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { Loader2 } from 'lucide-react'
import dynamic from 'next/dynamic'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { noteStyle } from '@/app/(app)/(workspace)/notes/NoteParts'
import { loadFiles, saveFiles, saveScene, setWhiteboardColor, whiteboardTicket, type BoardFile } from '@/app/(app)/whiteboardActions'
import { useRealtime, type RealtimeFrame, type RealtimeMember, type RealtimeStatus } from '@/lib/realtime/useRealtime'
import { NOTE_PALETTE } from '@/lib/noteTypes'
import { fileIdsOf, type SceneElement } from '@/lib/whiteboard'
import { useI18n } from '@/providers/I18n'
import { useTheme } from '@/providers/Theme'
import { cn } from '@/utilities/cn'

import { BoardTools, type ToolState } from './BoardTools'
import { loadPersianFont } from './persianFont'

type ExcalidrawModule = typeof import('@excalidraw/excalidraw')

let excalidrawModule: ExcalidrawModule | null = null
const loadExcalidraw = async () => {
  await loadPersianFont()
  excalidrawModule ??= await import('@excalidraw/excalidraw')
  return excalidrawModule
}

const Excalidraw = dynamic(async () => (await loadExcalidraw()).Excalidraw, {
  loading: () => (
    <div className="grid h-full place-items-center text-muted-foreground">
      <Loader2 aria-hidden className="size-6 animate-spin" />
    </div>
  ),
  ssr: false,
})

const SAVE_DELAY = 1200
const POINTER_EVERY = 40
/** While something is unsaved after a failure, try again this often. */
const RETRY_EVERY = 15_000

export type BoardRef = { id: number } | { token: string }

export type EditorPresence = {
  /** Downloads the board as it is in this tab: a PNG that carries the scene (opens by dropping it on a board). */
  exportBackup: (name: string) => Promise<void>
  /** Saves pending changes now (before leaving the board); false if some of the work is not stored. */
  flush: () => Promise<boolean>
  members: RealtimeMember[]
  saving: SaveState
  self: null | RealtimeMember
  status: RealtimeStatus
}
export type SaveState = 'dirty' | 'error' | 'saved' | 'saving'

/**
 * The live board: Excalidraw joined to its realtime room (`wb:<id>`). Editors broadcast the
 * elements they change (by version) and save the whole scene a moment after the last change;
 * peers merge what they receive with Excalidraw's own `reconcileElements`. Viewers (view shares
 * and the public link) get the same live stream in view mode.
 */
export const WhiteboardEditor: React.FC<{
  /** The app's controls (back, name, share). With them, one floating toolbar replaces Excalidraw's. */
  bar?: React.ReactNode
  board: BoardRef
  initialColor?: string
  initialElements: SceneElement[]
  /** What the server decided on page load; the live ticket may narrow it later. */
  initialRole: 'edit' | 'view'
  /** Controls for the phone ⋮ menu. */
  more?: React.ReactNode
  onPresence?: (p: EditorPresence) => void // eslint-disable-line no-unused-vars
}> = ({ bar, board, initialColor = 'default', initialElements, initialRole, more, onPresence }) => {
  const { locale, t } = useI18n()
  const { theme } = useTheme()
  const api = useRef<ExcalidrawImperativeAPI | null>(null)
  const [role, setRole] = useState(initialRole)
  const canEdit = role === 'edit' && 'id' in board
  const boardId = 'id' in board ? board.id : null
  const boardKey = 'id' in board ? `id:${board.id}` : `t:${board.token}`

  // Versions of elements already known to the room: only newer ones are broadcast.
  const sent = useRef(new Map<string, number>())
  // File ids stored on the server, or being fetched from it.
  const knownFiles = useRef(new Set<string>())
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const dirty = useRef(false)
  const savingNow = useRef<Promise<void> | null>(null)
  const failed = useRef(false)
  // Images added here that the server does not have yet.
  const unsentFiles = useRef(new Map<string, BoardFile>())
  const uploading = useRef<Promise<void>>(Promise.resolve())
  const [filesFailed, setFilesFailed] = useState(false)
  const lastPointer = useRef(0)
  const [saving, setSaving] = useState<SaveState>('saved')
  const [collaborators, setCollaborators] = useState(new Map<SocketId, Collaborator>())
  const deniedOnce = useRef(false)
  const root = useRef<HTMLDivElement | null>(null)
  const pill = useRef<HTMLDivElement | null>(null)
  const [pillHeight, setPillHeight] = useState(46)
  const [tool, setTool] = useState<ToolState>({ empty: !initialElements.some((e) => !e.isDeleted), locked: false, type: 'selection', zoom: 1 })

  // The toolbar wraps on narrow screens: Excalidraw's panels start below it.
  useEffect(() => {
    const el = pill.current
    if (!el) return
    const ro = new ResizeObserver(() => setPillHeight(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    for (const e of initialElements) sent.current.set(e.id, e.version)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------ files ------------------------------ */

  const fetchFiles = useCallback(
    async (ids: string[], tries = 3) => {
      const missing = ids.filter((id) => !knownFiles.current.has(id))
      if (!missing.length) return
      missing.forEach((id) => knownFiles.current.add(id))
      const files = await loadFiles(board, missing).catch(() => [] as BoardFile[])
      if (files.length) api.current?.addFiles(files as unknown as BinaryFileData[])
      const got = new Set(files.map((f) => f.id))
      const still = missing.filter((id) => !got.has(id))
      // A peer may still be uploading the image: try again shortly.
      if (still.length && tries > 1) {
        still.forEach((id) => knownFiles.current.delete(id))
        setTimeout(() => void fetchFiles(still, tries - 1), 1500)
      }
    },
    [board],
  )

  /** Whether an image still on the board is missing from the server. */
  const imagesUnsent = useCallback(() => {
    if (!unsentFiles.current.size || !api.current) return false
    return fileIdsOf(api.current.getSceneElements() as unknown as SceneElement[]).some((id) => unsentFiles.current.has(id))
  }, [])

  const toastOnce = useCallback((message: string) => {
    if (deniedOnce.current) return
    deniedOnce.current = true
    toast.error(message)
  }, [])

  /** Uploads the waiting images, one request each (a request has a size limit). */
  const sendFiles = useCallback(() => {
    uploading.current = uploading.current.then(async () => {
      if (!boardId) return
      for (const f of [...unsentFiles.current.values()]) {
        const result = await saveFiles(boardId, [f]).catch(() => ({ error: t('common.error') }))
        if (result.error) toastOnce(result.error)
        else unsentFiles.current.delete(f.id)
      }
      setFilesFailed(imagesUnsent())
    })
    return uploading.current
  }, [boardId, imagesUnsent, t, toastOnce])

  const uploadFiles = useCallback(
    (files: BinaryFiles) => {
      if (!boardId) return
      const fresh = Object.values(files).filter((f) => !knownFiles.current.has(f.id))
      if (!fresh.length) return
      for (const f of fresh) {
        knownFiles.current.add(f.id)
        unsentFiles.current.set(f.id, { created: f.created, dataURL: f.dataURL, id: f.id, mimeType: f.mimeType })
      }
      void sendFiles()
    },
    [boardId, sendFiles],
  )

  /* ------------------------------ saving ------------------------------ */

  const saveDrawing = useCallback(async () => {
    if (!boardId || !api.current) return
    dirty.current = false
    setSaving('saving')
    const elements = api.current.getSceneElementsIncludingDeleted()
    // null clears the stored cover (the board is now empty); undefined leaves it as is (the
    // export failed, which says nothing about what the board actually holds).
    let preview: null | string | undefined
    try {
      const { exportToSvg } = await loadExcalidraw()
      const live = elements.filter((e) => !e.isDeleted)
      if (!live.length) preview = null
      else {
        const svg = await exportToSvg({
          appState: { exportBackground: false, exportWithDarkMode: false },
          elements: live,
          files: null,
          skipInliningFonts: true,
        })
        preview = svg.outerHTML
      }
    } catch {
      // Unknown: keep whatever cover was already stored.
    }
    const result = await saveScene(boardId, elements, preview).catch(() => ({ error: t('common.error') }))
    failed.current = Boolean(result.error)
    if (result.error) {
      dirty.current = true
      setSaving('error')
      toastOnce(result.error)
    } else {
      if (!unsentFiles.current.size) deniedOnce.current = false
      setSaving(dirty.current ? 'dirty' : 'saved')
    }
  }, [boardId, t, toastOnce])

  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current)
    if (!boardId || !api.current) return true
    while (savingNow.current) await savingNow.current
    if (dirty.current) {
      savingNow.current = saveDrawing().finally(() => (savingNow.current = null))
      await savingNow.current
    }
    await sendFiles()
    return !failed.current && !imagesUnsent()
  }, [boardId, imagesUnsent, saveDrawing, sendFiles])

  const saveState: SaveState = filesFailed && saving !== 'saving' ? 'error' : saving

  useEffect(() => {
    if (saveState !== 'error') return
    const retry = setInterval(() => void flush(), RETRY_EVERY)
    return () => clearInterval(retry)
  }, [flush, saveState])

  const scheduleSave = useCallback(() => {
    dirty.current = true
    setSaving('dirty')
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void flush(), SAVE_DELAY)
  }, [flush])

  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && void flush()
    const leave = (e: BeforeUnloadEvent) => {
      if (!dirty.current && !savingNow.current && !imagesUnsent()) return
      void flush()
      e.preventDefault()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('beforeunload', leave)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('beforeunload', leave)
      void flush()
    }
  }, [flush, imagesUnsent])

  const [color, setColor] = useState(initialColor)

  const exportBackup = useCallback(
    async (name: string) => {
      const editor = api.current
      if (!editor) return
      const { exportToBlob, serializeAsJSON } = await loadExcalidraw()
      const elements = editor.getSceneElements()
      const files = editor.getFiles()
      const appState = { ...editor.getAppState(), viewBackgroundColor: NOTE_PALETTE[color]?.[0] || '#ffffff' }
      let extension = 'excalidraw.png'
      const blob = await exportToBlob({
        appState: { ...appState, exportBackground: true, exportEmbedScene: true },
        elements,
        files,
        mimeType: 'image/png',
      }).catch(() => {
        // Too large for a picture: the scene file alone.
        extension = 'excalidraw'
        return new Blob([serializeAsJSON(elements, appState, files, 'local')], { type: 'application/json' })
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'whiteboard'}.${extension}`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    },
    [color],
  )

  /* ------------------------------ live room ------------------------------ */

  const applyRemote = useCallback(
    (remote: SceneElement[]) => {
      const excali = excalidrawModule
      const editor = api.current
      if (!excali || !editor || !Array.isArray(remote) || !remote.length) return
      const merged = excali.reconcileElements(
        editor.getSceneElementsIncludingDeleted(),
        remote as never,
        editor.getAppState(),
      )
      for (const e of remote) sent.current.set(e.id, Math.max(sent.current.get(e.id) ?? 0, e.version))
      editor.updateScene({ captureUpdate: excali.CaptureUpdateAction.NEVER, elements: merged })
      void fetchFiles(fileIdsOf(remote))
    },
    [fetchFiles],
  )

  const getTicket = useCallback(async () => {
    const result = await whiteboardTicket(board)
    if (result.role) setRole(result.role)
    return result
  }, [board])

  const onFrame = useCallback(
    (frame: RealtimeFrame) => {
      const data = frame.data as Record<string, unknown> | undefined
      switch (frame.type) {
        case 'welcome': {
          const others = ((data?.members ?? []) as RealtimeMember[]).filter(
            (m) => m.id !== (data?.self as RealtimeMember | undefined)?.id && m.role === 'edit',
          )
          // Catch up with changes a peer hasn't saved yet.
          if (others[0]) live.send('scene:request', {}, others[0].id)
          // Re-announce our own unsaved work after a reconnect.
          if (dirty.current && api.current) live.send('scene:update', { elements: api.current.getSceneElementsIncludingDeleted() })
          break
        }
        case 'scene:request':
          if (frame.from && api.current && role === 'edit')
            live.send('scene:sync', { elements: api.current.getSceneElementsIncludingDeleted() }, frame.from)
          break
        case 'scene:update':
        case 'scene:sync':
          applyRemote((data?.elements ?? []) as SceneElement[])
          break
        case 'pointer':
          if (!frame.from) break
          setCollaborators((prev) => {
            const next = new Map(prev)
            const id = frame.from as SocketId
            next.set(id, {
              ...prev.get(id),
              button: data?.button as Collaborator['button'],
              pointer: data?.pointer as Collaborator['pointer'],
              selectedElementIds: data?.selectedElementIds as Collaborator['selectedElementIds'],
            })
            return next
          })
          break
        case 'board:color':
          setColor(String(data?.color ?? 'default'))
          break
        case 'error':
          if ((data?.code as string) === 'forbidden') setRole('view')
          break
      }
    },
    [applyRemote, role], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const live = useRealtime({ getTicket, onFrame })

  // Presence → Excalidraw's collaborators (names and colours on the cursors).
  useEffect(() => {
    setCollaborators((prev) => {
      const next = new Map<SocketId, Collaborator>()
      for (const m of live.members) {
        if (m.id === live.self?.id) continue
        const id = m.id as SocketId
        next.set(id, {
          ...prev.get(id),
          avatarUrl: m.avatar ?? undefined,
          color: { background: m.color, stroke: m.color },
          id: m.userId,
          socketId: id,
          username: m.name,
        })
      }
      return next
    })
  }, [live.members, live.self?.id])

  useEffect(() => {
    api.current?.updateScene({ collaborators })
  }, [collaborators])

  useEffect(() => {
    onPresence?.({ exportBackup, flush, members: live.members, saving: saveState, self: live.self, status: live.status })
  }, [exportBackup, flush, live.members, live.self, live.status, onPresence, saveState])

  const pickColor = useCallback(
    async (next: string) => {
      setColor(next)
      live.send('board:color', { color: next })
      if (!boardId) return
      const result = await setWhiteboardColor(boardId, next).catch(() => ({ error: t('common.error') }))
      if (result.error) toast.error(result.error)
    },
    [boardId, live, t],
  )

  /** Empties the board; one undo step brings everything back. */
  const clearBoard = useCallback(() => {
    const editor = api.current
    if (!editor || !excalidrawModule) return
    editor.updateScene({
      captureUpdate: excalidrawModule.CaptureUpdateAction.IMMEDIATELY,
      elements: editor.getSceneElementsIncludingDeleted().map((e) =>
        e.isDeleted ? e : { ...e, isDeleted: true, updated: Date.now(), version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) },
      ),
    })
  }, [])

  /** The canvas is see-through over the palette colour; the export dialog gets the colour itself. */
  const exportImage = useCallback(() => {
    api.current?.updateScene({
      appState: { openDialog: { name: 'imageExport' }, viewBackgroundColor: NOTE_PALETTE[color]?.[0] || '#ffffff' },
    })
  }, [color])

  /* ------------------------------ editor events ------------------------------ */

  const onChange = useCallback(
    (elements: readonly OrderedExcalidrawElement[], state: AppState, files: BinaryFiles) => {
      // Libraries are not offered (their buttons are hidden in CSS); the `0` key still opens them.
      if (state.openSidebar?.tab === 'library') api.current?.updateScene({ appState: { openSidebar: null } })
      if (state.viewBackgroundColor !== 'transparent' && state.openDialog?.name !== 'imageExport')
        api.current?.updateScene({ appState: { viewBackgroundColor: 'transparent' } })
      const next = { empty: !elements.some((e) => !e.isDeleted), locked: state.activeTool.locked, type: state.activeTool.type as string, zoom: state.zoom.value }
      setTool((prev) => (prev.empty === next.empty && prev.locked === next.locked && prev.type === next.type && prev.zoom === next.zoom ? prev : next))
      if (!canEdit) return
      const changed = elements.filter((e) => e.version > (sent.current.get(e.id) ?? -1))
      if (!changed.length) return
      for (const e of changed) sent.current.set(e.id, e.version)
      live.send('scene:update', { elements: changed })
      scheduleSave()
      if (changed.some((e) => e.type === 'image')) uploadFiles(files)
    },
    [canEdit, live, scheduleSave, uploadFiles],
  )

  const onPointerUpdate = useCallback(
    (p: { button: 'down' | 'up'; pointer: { tool: 'laser' | 'pointer'; x: number; y: number } }) => {
      const now = Date.now()
      if (now - lastPointer.current < POINTER_EVERY) return
      lastPointer.current = now
      live.send('pointer', {
        button: p.button,
        pointer: p.pointer,
        selectedElementIds: api.current?.getAppState().selectedElementIds,
      })
    },
    [live],
  )

  const initialData = useMemo(
    () => ({
      appState: { viewBackgroundColor: 'transparent' },
      elements: initialElements as never,
      scrollToContent: true,
    }),
    [boardKey], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <div
      className="relative h-full w-full"
      ref={root}
      style={{ '--tb-bar': `${pillHeight + 16}px` } as React.CSSProperties}
    >
      {bar && (
        <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex justify-center px-2">
          <div
            className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-xl border max-sm:w-full max-sm:flex-nowrap max-sm:justify-between bg-popover p-1 text-popover-foreground shadow-md"
            ref={pill}
          >
            {bar}
            <BoardTools
              api={api}
              canEdit={canEdit}
              color={color}
              more={more}
              onClear={clearBoard}
              onColor={(next) => void pickColor(next)}
              onExport={exportImage}
              root={root}
              {...tool}
            />
          </div>
        </div>
      )}
      {/* The canvas stays LTR; Persian menus are mirrored in CSS. */}
      <div
        className={cn('tb-whiteboard h-full w-full', color === 'default' ? 'bg-background' : 'keep-swatch')}
        data-bar={bar ? '' : undefined}
        data-lang={locale}
        dir="ltr"
        style={noteStyle(color)}
      >
        <Excalidraw
          excalidrawAPI={(a) => {
            api.current = a
            void fetchFiles(fileIdsOf(initialElements))
          }}
          initialData={initialData}
          isCollaborating={live.status === 'open'}
          langCode={locale === 'fa' ? 'fa-IR' : 'en'}
          onChange={onChange}
          onPointerUpdate={onPointerUpdate}
          theme={theme === 'dark' ? 'dark' : 'light'}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
          viewModeEnabled={!canEdit}
        />
      </div>
    </div>
  )
}
