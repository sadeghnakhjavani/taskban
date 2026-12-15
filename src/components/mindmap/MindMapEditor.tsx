'use client'

import {
  Brackets,
  CornerDownLeft,
  EllipsisVertical,
  FileText,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  Loader2,
  Palette,
  Redo2,
  Save,
  Spline,
  SquareDashed,
  SquareX,
  Undo2,
  WrapText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import MindMap from 'simple-mind-map'
import TextEdit from 'simple-mind-map/src/core/render/TextEdit.js'
import quickCreateChildBtn from 'simple-mind-map/src/core/render/node/quickCreateChildBtn.js'
import AssociativeLine from 'simple-mind-map/src/plugins/AssociativeLine.js'
import Drag from 'simple-mind-map/src/plugins/Drag.js'
import Export from 'simple-mind-map/src/plugins/Export.js'
import ExportPDF from 'simple-mind-map/src/plugins/ExportPDF.js'
import KeyboardNavigation from 'simple-mind-map/src/plugins/KeyboardNavigation.js'
import NodeImgAdjust from 'simple-mind-map/src/plugins/NodeImgAdjust.js'
import OuterFrame from 'simple-mind-map/src/plugins/OuterFrame.js'
import RichText from 'simple-mind-map/src/plugins/RichText.js'
import Select from 'simple-mind-map/src/plugins/Select.js'
import { handleSelfCloseTags, removeHTMLEntities } from 'simple-mind-map/src/utils/index.js'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { uploadMedia } from '@/components/board/mediaUpload'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import type { MindMapDoc, MindMapNodeData } from '@/lib/mindmapDoc'
import { safeUrl, sanitizeMindmap } from '@/lib/mindmapSanitize'
import { checkSmmFormatData } from 'simple-mind-map/src/utils/index.js'
import { useI18n } from '@/providers/I18n'
import { useTheme } from '@/providers/Theme'
import { cn } from '@/utilities/cn'
import { textDir } from '@/utilities/textDir'

import {
  registerThemes,
  relationshipOverrides,
  TASKBAN_THEMES,
  THEME_GROUPS,
  themeName,
} from './themes'

// Plugins, themes and patches register globally on the classes, once per page load.
let registered = false
function registerOnce() {
  if (registered) return
  registered = true
  MindMap.usePlugin(Drag)
    .usePlugin(Select)
    .usePlugin(KeyboardNavigation)
    .usePlugin(AssociativeLine)
    .usePlugin(OuterFrame)
    .usePlugin(NodeImgAdjust)
    .usePlugin(RichText)
    .usePlugin(Export)
    .usePlugin(ExportPDF)
  registerThemes(MindMap)

  // Library bug: the relationship tool's overlap check is throttled, so a mouse move followed by
  // a quick click runs it after the line is finished, on a null start node, and throws.
  const lineProto = AssociativeLine.prototype
  const checkOverlap = lineProto.checkOverlapNode
  lineProto.checkOverlapNode = function (this: any, ...args: unknown[]) {
    if (this.creatingStartNode) checkOverlap.apply(this, args)
  }

  // Library behaviour: the edit box of a node without a fill is painted white, which hides light
  // text on dark themes. Use the canvas colour the node is already readable on.
  const background = TextEdit.prototype.getBackground
  TextEdit.prototype.getBackground = function (this: any, node: any) {
    const { style } = node
    const canvas = this.mindMap.themeConfig.backgroundColor
    const bare = !style.merge('gradientStyle') && style.merge('fillColor') === 'transparent'
    return bare && canvas && canvas !== 'transparent' ? canvas : background.call(this, node)
  }

  // The quick "+" (add child) button sits where the layout puts the expand button: under the
  // node in org charts, timelines and fishbones, where the next node blocks it. Always put it
  // in front of the node instead, on the side its children grow towards.
  // (Patched on the mixin object: the library copies it onto the node prototype when the
  // first node is built, which would overwrite a prototype patch.)
  const show = quickCreateChildBtn.showQuickCreateChildBtn
  quickCreateChildBtn.showQuickCreateChildBtn = function (this: any, ...args: unknown[]) {
    show.apply(this, args)
    const btn = this._quickCreateChildBtn
    if (!btn || !this._showQuickCreateChildBtn) return
    const { width, height, expandBtnSize } = this
    const gap = 6
    // `dir` is only meaningful in layouts that grow sideways; other layouts can leave it stale.
    const { layout } = this.mindMap.opt
    const growsLeft =
      layout === 'logicalStructureLeft' || (layout === 'mindMap' && this.dir === 'left')
    const x = growsLeft ? -expandBtnSize - gap : width + gap
    const { translateX, translateY } = btn.transform()
    btn.translate(x - translateX, height / 2 - translateY)
  }
}

export type { MindMapNodeData }
export type MindMapHandle = {
  /** `commit` ends a name still being typed so it is included. */
  getDoc: (commit?: boolean) => Promise<MindMapDoc | null>
  /**
   * A small SVG snapshot for the list cover: a string replaces the stored cover, `undefined`
   * (rendering failed) leaves it as is.
   */
  getPreview: () => Promise<string | undefined>
  isEditing: () => boolean
}

export const LAYOUTS = [
  { fa: 'نقشه‌ی ذهنی', en: 'Mind map', value: 'mindMap' },
  { fa: 'منطقی (راست)', en: 'Logical (right)', value: 'logicalStructure' },
  { fa: 'منطقی (چپ)', en: 'Logical (left)', value: 'logicalStructureLeft' },
  { fa: 'چارت سازمانی', en: 'Org chart', value: 'organizationStructure' },
  { fa: 'درخت فهرستی', en: 'Catalog tree', value: 'catalogOrganization' },
  { fa: 'خط زمانی', en: 'Timeline', value: 'timeline' },
  { fa: 'خط زمانی ۲', en: 'Timeline 2', value: 'timeline2' },
  { fa: 'خط زمانی عمودی', en: 'Vertical timeline', value: 'verticalTimeline' },
  { fa: 'استخوان ماهی', en: 'Fishbone', value: 'fishbone' },
  { fa: 'استخوان ماهی (راست)', en: 'Fishbone (right)', value: 'rightFishbone' },
] as const

// Keys as the library reports them to beforeShortcutRun (combined bindings like 'Del|Backspace' arrive split).
const ROOT_BLOCKED_KEYS = new Set(['Del', 'Backspace', 'Shift+Backspace', 'Enter', 'Control+x'])
// While a node's text is being edited, only these reach the library; everything else
// (Ctrl+C/V/X/Z/A, Backspace, arrows…) stays native text editing.
const EDITING_KEYS = new Set(['Enter', 'Tab'])
const EDIT_BOX =
  '.smm-richtext-node-edit-wrap, .smm-node-edit-wrap, .associative-line-text-edit-warp'

const isFormField = (el: HTMLElement) =>
  el.isContentEditable ||
  ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) ||
  el.getAttribute('role') === 'combobox'

// No JPG: the library asks for 'image/jpg', which browsers answer with a PNG.
const EXPORT_FORMATS = ['png', 'pdf', 'svg'] as const

const btn =
  'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-muted disabled:cursor-default disabled:opacity-40'
const sep = <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border max-sm:hidden" />

const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()

/** The map's content, without what only describes this session (ids filled in on load, selection). */
const contentOf = (data: unknown) =>
  JSON.stringify(data, (key, value) => (key === 'uid' || key === 'isActive' ? undefined : value))

/**
 * Replaces the library's paste (Ctrl+V on a node). Its version gives up silently when the browser
 * denies clipboard access, and inserts whatever map JSON is on the clipboard unsanitized, so a
 * page that put crafted data there could inject script. Here: clipboard text first (map JSON
 * from another tab, or plain lines → one child per line), else the in-memory copy; always sanitized.
 */
async function pasteInto(map: any) {
  if (!map.renderer.activeNodeList.length) return
  let text = ''
  try {
    text = await navigator.clipboard.readText()
  } catch {
    // Permission denied or unsupported: fall back to the node copied inside this editor.
  }
  const smm = text ? checkSmmFormatData(text) : null
  const copied = smm?.isSmm ? smm.data : !text ? map.renderer.beingCopyData : null
  if (copied) {
    const nodes = sanitizeMindmap(Array.isArray(copied) ? copied : [copied])
    map.execCommand('INSERT_MULTI_CHILD_NODE', [], structuredClone(nodes))
    return
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length) return
  map.execCommand(
    'INSERT_MULTI_CHILD_NODE',
    [],
    sanitizeMindmap(lines.map((line) => ({ data: { text: line }, children: [] }))),
  )
}

type Field = 'hyperlink' | 'note'
type NotePopup = { left: number; text: string; top: number }

export const MindMapEditor: React.FC<{
  /** The app's controls at the start of the floating toolbar (back, name, share). */
  bar: React.ReactNode
  /** Controls at its end. */
  barEnd?: React.ReactNode
  /** Filled with a reader for the current map, for saving. */
  handleRef?: React.RefObject<MindMapHandle | null>
  initialData: MindMapNodeData
  initialLayout?: string
  /** Null follows the app's light/dark theme. */
  initialTheme?: null | string
  /** File name for "save as". */
  name: string
  onDirty?: () => void
  readOnly?: boolean
}> = ({
  bar,
  barEnd,
  handleRef,
  initialData,
  initialLayout = 'mindMap',
  initialTheme,
  name,
  onDirty,
  readOnly,
}) => {
  const { digits, dir, locale, t } = useI18n()
  const { theme: appTheme } = useTheme()
  const fa = locale === 'fa'
  const rootRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const mapRef = useRef<any>(null)
  const onDirtyRef = useRef(onDirty)
  onDirtyRef.current = onDirty

  const autoTheme = appTheme === 'dark' ? TASKBAN_THEMES.dark : TASKBAN_THEMES.light
  const [active, setActive] = useState<any[]>([])
  const [layout, setLayout] = useState(initialLayout)
  const [theme, setTheme] = useState<string>(initialTheme || autoTheme)
  // The map is built a tick after mount, by which time the app theme may have resolved.
  const themeRef = useRef(theme)
  themeRef.current = theme
  const [note, setNote] = useState<NotePopup | null>(null)
  const [editing, setEditing] = useState<{ field: Field; value: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [zoom, setZoom] = useState(1)
  const label = useCallback((faText: string, enText: string) => (fa ? faText : enText), [fa])

  const docRef = useRef({ autoTheme, layout, theme })
  docRef.current = { autoTheme, layout, theme }
  React.useImperativeHandle(
    handleRef,
    () => ({
      isEditing: () => !!mapRef.current?.richText?.showTextEdit,
      getPreview: async () => {
        const map = mapRef.current
        if (!map?.doExport) return undefined
        try {
          // Not `map.export('svg')`: that ends any name being typed and returns a base64 data
          // URL, not a raw `<svg>` string.
          const { node } = await map.doExport.getSvgData()
          await map.doExport.drawBackgroundToSvg(node)
          // Node text is HTML inside a foreignObject; an unescaped entity or self-closing tag
          // (e.g. a stray `&nbsp;` or `<br>`) would make the SVG invalid XML.
          const svg = handleSelfCloseTags(removeHTMLEntities(node.svg()))
          return svg.length < 400_000 && svg.startsWith('<svg') ? svg : undefined
        } catch {
          return undefined
        }
      },
      getDoc: async (commit = true) => {
        const map = mapRef.current
        if (!map) return null
        // Commit a name still being typed, and let the library's throttled change event pass.
        if (commit) map.renderer.textEdit.hideEditTextBox()
        await new Promise((resolve) => window.setTimeout(resolve, 200))
        const { autoTheme, layout, theme } = docRef.current
        return {
          layout,
          root: sanitizeMindmap(map.getData(false) as MindMapNodeData),
          theme: theme === autoTheme ? null : theme,
        }
      },
    }),
    [],
  )

  const applyTheme = useCallback((value: string) => {
    const map = mapRef.current
    if (!map) return
    // Overrides first without rendering, then the theme with a full re-render: the other order
    // re-renders only line colours and leaves nodes in the previous theme's fills.
    map.setThemeConfig(relationshipOverrides(value), true)
    // Relationship lines are not redrawn by a theme change; repaint them after it renders.
    const repaint = () => {
      map.off('node_tree_render_end', repaint)
      map.associativeLine?.renderAllLines()
    }
    map.on('node_tree_render_end', repaint)
    map.setTheme(value)
  }, [])

  useEffect(() => {
    const el = containerRef.current
    const root = rootRef.current
    if (!el || !root) return
    registerOnce()
    let map: any = null
    let timer = 0
    // uid of the node whose name is being typed right after it was created (the library's own
    // flag is cleared as soon as the editor gets a selection).
    let insertingUid: null | string = null
    let touched = false
    const touch = () => {
      touched = true
    }
    window.addEventListener('pointerdown', touch, true)
    window.addEventListener('keydown', touch, true)

    const create = () => {
      map = new MindMap({
        el,
        data: sanitizeMindmap(initialData),
        layout: docRef.current.layout,
        readonly: readOnly,
        theme: themeRef.current,
        themeConfig: relationshipOverrides(themeRef.current),
        fit: true,
        // Keeps a fitted map clear of the floating toolbar.
        fitPadding: 80,
        // Edit boxes live inside our wrapper so they inherit its `dir` (RTL caret in Persian).
        customInnerElsAppendTo: root,
        // The library defaults these to Chinese.
        defaultInsertSecondLevelNodeText: label('شاخه‌ی اصلی', 'Main topic'),
        defaultInsertBelowSecondLevelNodeText: label('زیرشاخه', 'Subtopic'),
        defaultGeneralizationText: label('خلاصه', 'Summary'),
        defaultAssociativeLineText: label('رابطه', 'Relationship'),
        defaultOuterFrameText: label('محدوده', 'Zone'),
        beforeTextEdit: (node: any, isInserting: boolean) => {
          insertingUid = isInserting ? String(node.getData('uid')) : null
          return true
        },
        // Shortcuts work wherever the editor is in use, not only with the pointer over the canvas.
        enableShortcutOnlyWhenMouseInSvg: false,
        customCheckEnableShortcut: (e: KeyboardEvent) => {
          const target = e.target as HTMLElement
          if (target.closest?.(EDIT_BOX)) {
            const key = e.key === 'Enter' || e.key === 'Tab' ? e.key : ''
            return EDITING_KEYS.has(key) && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey
          }
          if (target === document.body) return true
          if (!root.contains(target) || isFormField(target)) return false
          // On a focused toolbar button, keep Enter/Space/Tab for the button and focus order.
          if (target.closest('button')) return e.ctrlKey || e.metaKey || e.key === 'Delete'
          return true
        },
        // The central topic stays: the library's removeNode() on the root silently wipes all
        // its branches, and it has no siblings to insert. Returning true cancels the shortcut.
        beforeShortcutRun: (key: string, list: { isRoot?: boolean }[]) =>
          list.some((n) => n.isRoot) && ROOT_BLOCKED_KEYS.has(key),
        // Never let the library navigate on its own: re-validate the URL and drop the opener.
        customHyperlinkJump: (link: string) => {
          const url = safeUrl(link)
          if (url) window.open(url, '_blank', 'noopener,noreferrer')
        },
        // Our React popover instead of the library's absolutely-positioned div.
        customNoteContentShow: {
          show: (text: string, left: number, top: number) => setNote({ left, text, top }),
          hide: () => setNote(null),
        },
      })
      mapRef.current = map
      if (process.env.NODE_ENV === 'development') Object.assign(window, { __mindmap: map })
      map.keyCommand.addShortcut('Control+Shift+z', () => map.execCommand('FORWARD'))
      map.renderer.paste = () => pasteInto(map)
      const readZoom = () => setZoom(map.view.scale)
      map.on('scale', readZoom)
      map.on('view_data_change', readZoom)
      map.on('node_active', (_node: unknown, list: any[]) => setActive([...list]))
      // The library rewrites text markup on its first render and reports that as a change;
      // nothing is an edit until the user has touched the page.
      let content = contentOf(map.getData(false))
      map.on('data_change', (data: unknown) => {
        const next = contentOf(data)
        if (next === content) return
        content = next
        if (touched) onDirtyRef.current?.()
      })
    }

    // The library throws on a 0×0 container, so build only once the element has a size, and
    // on the next tick: React StrictMode mounts, unmounts and remounts in dev, and the
    // library's destroy() leaves timers that crash on a torn-down instance.
    const resize = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return
      if (map) map.resize()
      else if (!timer) timer = window.setTimeout(create, 0)
    })
    resize.observe(el)

    // Escape while typing a node name: a brand-new node left unnamed is dropped; otherwise
    // editing ends and the node stays selected without a caret (XMind behaviour).
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !map) return
      const rich = map.richText
      if (!rich?.showTextEdit) return
      e.preventDefault()
      e.stopPropagation()
      const node = rich.node
      const inserting = !!node && String(node.getData('uid')) === insertingUid
      insertingUid = null
      const text = plainText(rich.getEditText())
      const unnamed =
        !text ||
        (inserting &&
          [
            map.opt.defaultInsertSecondLevelNodeText,
            map.opt.defaultInsertBelowSecondLevelNodeText,
          ].includes(text))
      rich.hideEditText()
      if (unnamed && node && !node.isRoot) {
        // Select where the user came from: the previous sibling, else the parent.
        const siblings: any[] = node.parent?.children ?? []
        const back = siblings[siblings.indexOf(node) - 1] ?? node.parent
        const backUid = back?.getData('uid')
        map.execCommand('REMOVE_NODE', [node])
        const reselect = () => {
          map.off('node_tree_render_end', reselect)
          map.renderer.findNodeByUid(backUid)?.active()
        }
        if (backUid) map.on('node_tree_render_end', reselect)
      }
      // A named node simply stays selected (it already is): no caret, no extra history entry.
      ;(document.activeElement as HTMLElement | null)?.blur()
    }
    window.addEventListener('keydown', onEscape, true)

    return () => {
      window.removeEventListener('keydown', onEscape, true)
      window.removeEventListener('pointerdown', touch, true)
      window.removeEventListener('keydown', touch, true)
      window.clearTimeout(timer)
      resize.disconnect()
      map?.destroy()
      mapRef.current = null
    }
    // The map owns its data after mount; re-creating it on every prop change would lose undo history.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // While a TaskBan theme is in use, follow the app's light/dark switch (only when the app
  // switches: picking the other TaskBan theme by hand must stick).
  const lastAuto = useRef(autoTheme)
  useEffect(() => {
    if (lastAuto.current === autoTheme) return
    lastAuto.current = autoTheme
    if (theme === TASKBAN_THEMES.dark || theme === TASKBAN_THEMES.light) {
      setTheme(autoTheme)
      applyTheme(autoTheme)
    }
  }, [autoTheme, theme, applyTheme])

  const exec = useCallback(
    (name: string, ...args: unknown[]) => mapRef.current?.execCommand(name, ...args),
    [],
  )
  const hasActive = active.length > 0
  const notRoot = hasActive && active.every((n) => !n.isRoot)

  const changeLayout = (value: string) => {
    setLayout(value)
    onDirtyRef.current?.()
    const map = mapRef.current
    if (!map) return
    map.setLayout(value)
    // Layouts differ a lot in footprint; re-fit once the new one has rendered.
    const fit = () => {
      map.off('node_tree_render_end', fit)
      map.view.fit()
    }
    map.on('node_tree_render_end', fit)
  }
  const changeTheme = (value: string) => {
    setTheme(value)
    onDirtyRef.current?.()
    applyTheme(value)
  }

  const openField = (field: Field) => {
    const node = active[0]
    if (!node) return
    setEditing({ field, value: String(node.getData(field) ?? '') })
  }
  const saveField = (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing) return
    const { field, value } = editing
    for (const node of active) {
      if (field === 'note') exec('SET_NODE_NOTE', node, sanitizeMindmap(value, 'note'))
      if (field === 'hyperlink') {
        const url = safeUrl(value)
        if (value.trim() && !url)
          return void toast.error(
            label(
              'فقط لینک‌های http و https پذیرفته می‌شوند.',
              'Only http and https links are allowed.',
            ),
          )
        exec('SET_NODE_HYPERLINK', node, url, '')
      }
    }
    setEditing(null)
  }

  /** Image from the computer: read its size locally, upload to Media, then set it as the node's cover. */
  const pickImage = async (file: File | undefined) => {
    const nodes = [...active]
    if (!file || !nodes.length) return
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) {
      return void toast.error(
        label('فقط تصویر PNG، JPG، GIF یا WebP.', 'Only PNG, JPG, GIF or WebP images.'),
      )
    }
    setUploading(true)
    try {
      const size = await new Promise<{ height: number; width: number }>((resolve, reject) => {
        const local = URL.createObjectURL(file)
        const img = new window.Image()
        img.onload = () => {
          URL.revokeObjectURL(local)
          resolve({ height: img.naturalHeight, width: img.naturalWidth })
        }
        img.onerror = () => reject(new Error('decode'))
        img.src = local
      })
      const { attachment } = await uploadMedia(file, file.name, () =>
        label('بارگذاری تصویر نشد.', 'Image upload failed.'),
      )
      const url = safeUrl(attachment.url)
      if (!url) throw new Error('url')
      const ratio = Math.min(1, 200 / size.width, 150 / size.height)
      for (const node of nodes) {
        exec('SET_NODE_IMAGE', node, {
          url,
          title: '',
          width: Math.round(size.width * ratio),
          height: Math.round(size.height * ratio),
        })
      }
    } catch {
      toast.error(label('بارگذاری تصویر نشد.', 'Image upload failed.'))
    } finally {
      setUploading(false)
    }
  }

  const tools: {
    disabled?: boolean
    icon: React.ElementType
    onClick: () => void
    spin?: boolean
    title: string
  }[][] = [
    [
      { icon: Undo2, onClick: () => exec('BACK'), title: label('واگرد (Ctrl+Z)', 'Undo (Ctrl+Z)') },
      {
        icon: Redo2,
        onClick: () => exec('FORWARD'),
        title: label('ازنو (Ctrl+Y)', 'Redo (Ctrl+Y)'),
      },
    ],
    [
      {
        disabled: !notRoot,
        icon: CornerDownLeft,
        onClick: () => exec('INSERT_NODE'),
        title: label('شاخه‌ی هم‌عرض (Enter)', 'Sibling (Enter)'),
      },
      {
        disabled: !hasActive,
        icon: WrapText,
        onClick: () => exec('INSERT_CHILD_NODE'),
        title: label('زیرشاخه (Tab)', 'Child (Tab)'),
      },
      {
        disabled: !notRoot,
        icon: SquareX,
        onClick: () => exec('REMOVE_NODE'),
        title: label('حذف (Delete)', 'Delete (Del)'),
      },
    ],
    [
      {
        disabled: !hasActive,
        icon: Spline,
        onClick: () => mapRef.current?.associativeLine.createLineFromActiveNode(),
        title: label('رابطه', 'Relationship'),
      },
      {
        disabled: !notRoot,
        icon: Brackets,
        onClick: () => exec('ADD_GENERALIZATION'),
        title: label('خلاصه', 'Summary'),
      },
      {
        disabled: !notRoot,
        icon: SquareDashed,
        onClick: () => exec('ADD_OUTER_FRAME', active),
        title: label('محدوده', 'Zone'),
      },
    ],
    [
      {
        disabled: !hasActive,
        icon: FileText,
        onClick: () => openField('note'),
        title: label('یادداشت', 'Note'),
      },
      {
        disabled: !hasActive || uploading,
        icon: uploading ? Loader2 : ImageIcon,
        onClick: () => fileRef.current?.click(),
        spin: uploading,
        title: label('تصویر از کامپیوتر', 'Image from computer'),
      },
    ],
  ]
  // Reached constantly, on every width: undo/redo and the hyperlink field (link and zoom are
  // its neighbours on the bar, rendered separately below).
  const linkTool = {
    disabled: !hasActive,
    icon: Link2,
    onClick: () => openField('hyperlink'),
    title: label('لینک', 'Link'),
  }

  // A viewer can only look around.
  const shownTools = readOnly ? [] : tools
  const shownLinkTool = readOnly ? null : linkTool
  // Node ops, relationships, notes, images, save, layout and theme are reached less often, so
  // they fold into "more"; undo/redo stay on the bar (the link button joins them, separately).
  const essentialTools = shownTools.slice(0, 1)
  const extraTools = shownTools.slice(1)
  const fieldTitle =
    editing && { hyperlink: label('لینک', 'Link'), note: label('یادداشت', 'Note') }[editing.field]

  const saveAs = async (format: (typeof EXPORT_FORMATS)[number]) => {
    try {
      await mapRef.current?.export(
        format,
        true,
        name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'mind-map',
      )
    } catch {
      toast.error(t('common.error'))
    }
  }

  // Each menu renders twice: once on the bar (hidden on phones) and once inside the "more"
  // popover (phones only), so a bigger trigger size there still fits.
  const SaveMenu = ({ className }: { className: string }) => (
    <DropdownMenu dir={dir} modal={false}>
      <DropdownMenuTrigger aria-label={t('draw.saveAs')} className={className} title={t('draw.saveAs')}>
        <Save aria-hidden className="size-[18px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{t('draw.saveAs')}</DropdownMenuLabel>
        {EXPORT_FORMATS.map((f) => (
          <DropdownMenuItem key={f} onSelect={() => void saveAs(f)}>
            {t(`draw.saveAs.${f}`)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const LayoutMenu = ({ className }: { className: string }) => (
    <DropdownMenu dir={dir} modal={false}>
      <DropdownMenuTrigger aria-label={label('ساختار', 'Layout')} className={className} title={label('ساختار', 'Layout')}>
        <LayoutTemplate aria-hidden className="size-[18px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-80 overflow-y-auto">
        <DropdownMenuRadioGroup onValueChange={changeLayout} value={layout}>
          {LAYOUTS.map((l) => (
            <DropdownMenuRadioItem key={l.value} value={l.value}>
              {fa ? l.fa : l.en}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const ThemeMenu = ({ className }: { className: string }) => (
    <DropdownMenu dir={dir} modal={false}>
      <DropdownMenuTrigger aria-label={label('تم', 'Theme')} className={className} title={label('تم', 'Theme')}>
        <Palette aria-hidden className="size-[18px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-80 overflow-y-auto">
        <DropdownMenuRadioGroup onValueChange={changeTheme} value={theme}>
          {(
            [
              ['taskban', label('تسک‌بان', 'TaskBan')],
              ['dark', label('تیره', 'Dark')],
              ['light', label('روشن', 'Light')],
            ] as const
          ).map(([group, title], i) => (
            <React.Fragment key={group}>
              {i > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel>{title}</DropdownMenuLabel>
              {THEME_GROUPS[group].map((v) => (
                <DropdownMenuRadioItem key={v} value={v}>
                  {themeName(v, fa)}
                </DropdownMenuRadioItem>
              ))}
            </React.Fragment>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    // Full screen like a whiteboard: one floating toolbar over the canvas.
    <div className="mindmap-editor relative size-full" dir={dir} ref={rootRef}>
      {/* The library draws into this element; it must have a non-zero size. */}
      <div
        className="mindmap-canvas absolute inset-0 overflow-hidden"
        dir="ltr"
        ref={containerRef}
      />

      <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex justify-center px-2">
        <div
          className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-xl border max-sm:w-full max-sm:flex-nowrap max-sm:justify-between bg-popover p-1 text-popover-foreground shadow-md"
          role="toolbar"
        >
          {bar}
          {essentialTools.map((group, i) => (
            <React.Fragment key={i}>
              {sep}
              {/* Undo sits left of redo in both directions, as their arrows point. */}
              <div className="flex gap-0.5" dir={i === 0 ? 'ltr' : undefined}>
                {group.map(({ disabled, icon: Icon, onClick, spin, title }) => (
                  <button
                    aria-label={title}
                    className={btn}
                    disabled={disabled}
                    key={title}
                    onClick={onClick}
                    title={title}
                    type="button"
                  >
                    <Icon aria-hidden className={cn('size-[18px]', spin && 'animate-spin')} />
                  </button>
                ))}
              </div>
            </React.Fragment>
          ))}
          {shownLinkTool && (
            <>
              {sep}
              <button
                aria-label={shownLinkTool.title}
                className={btn}
                disabled={shownLinkTool.disabled}
                onClick={shownLinkTool.onClick}
                title={shownLinkTool.title}
                type="button"
              >
                <Link2 aria-hidden className="size-[18px]" />
              </button>
            </>
          )}
          {/* Everything below stays on the bar from `sm` up; on phones it collapses into "more". */}
          <div className="hidden items-center gap-0.5 sm:flex">
            {sep}
            <SaveMenu className={btn} />
            {extraTools.map((group, i) => (
              <div className="flex gap-0.5" key={i}>
                {group.map(({ disabled, icon: Icon, onClick, spin, title }) => (
                  <button
                    aria-label={title}
                    className={btn}
                    disabled={disabled}
                    key={title}
                    onClick={onClick}
                    title={title}
                    type="button"
                  >
                    <Icon aria-hidden className={cn('size-[18px]', spin && 'animate-spin')} />
                  </button>
                ))}
              </div>
            ))}
            {!readOnly && (
              <>
                <LayoutMenu className={btn} />
                <ThemeMenu className={btn} />
              </>
            )}
          </div>
          {sep}
          <button
            aria-label={t('draw.zoomOut')}
            className={btn}
            onClick={() => mapRef.current?.view.narrow()}
            title={t('draw.zoomOut')}
            type="button"
          >
            <ZoomOut aria-hidden className="size-[18px]" />
          </button>
          <button
            className="h-9 min-w-12 shrink-0 cursor-pointer rounded-lg px-1 text-xs font-medium tabular-nums hover:bg-muted max-sm:hidden"
            onClick={() => mapRef.current?.view.fit()}
            title={t('draw.zoomReset')}
            type="button"
          >
            {digits(String(Math.round(zoom * 100)))}
            {dir === 'rtl' ? '٪' : '%'}
          </button>
          <button
            aria-label={t('draw.zoomIn')}
            className={btn}
            onClick={() => mapRef.current?.view.enlarge()}
            title={t('draw.zoomIn')}
            type="button"
          >
            <ZoomIn aria-hidden className="size-[18px]" />
          </button>
          {barEnd && (
            <>
              {sep}
              {barEnd}
            </>
          )}
          {/* Phones only: everything `sm:flex` above hid, in one menu. */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                aria-label={t('whiteboard.more')}
                className={cn(btn, 'sm:hidden')}
                title={t('whiteboard.more')}
                type="button"
              >
                <EllipsisVertical aria-hidden className="size-[18px]" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-auto max-w-[calc(100vw-1rem)] p-2" dir={dir}>
              <div className="grid grid-cols-5 gap-1">
                <SaveMenu className={cn(btn, 'size-10')} />
                {extraTools.flat().map(({ disabled, icon: Icon, onClick, spin, title }) => (
                  <button
                    aria-label={title}
                    className={cn(btn, 'size-10')}
                    disabled={disabled}
                    key={title}
                    onClick={onClick}
                    title={title}
                    type="button"
                  >
                    <Icon aria-hidden className={cn('size-[18px]', spin && 'animate-spin')} />
                  </button>
                ))}
                {!readOnly && (
                  <>
                    <LayoutMenu className={cn(btn, 'size-10')} />
                    <ThemeMenu className={cn(btn, 'size-10')} />
                  </>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <input
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={(e) => {
          void pickImage(e.target.files?.[0])
          e.target.value = ''
        }}
        ref={fileRef}
        type="file"
      />

      {note && (
        <div
          className="pointer-events-none fixed z-50 max-w-xs whitespace-pre-wrap rounded-xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg [unicode-bidi:plaintext]"
          style={{ left: note.left, top: note.top }}
        >
          {note.text}
        </div>
      )}

      <Dialog onOpenChange={(open) => !open && setEditing(null)} open={!!editing}>
        <DialogContent dir={dir}>
          <form className="grid gap-4" onSubmit={saveField}>
            <DialogHeader>
              <DialogTitle>{fieldTitle}</DialogTitle>
            </DialogHeader>
            {editing?.field === 'note' ? (
              <Textarea
                autoFocus
                dir={textDir(editing.value) ?? dir}
                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                rows={6}
                value={editing.value}
              />
            ) : (
              <Input
                autoFocus
                dir="ltr"
                onChange={(e) => editing && setEditing({ ...editing, value: e.target.value })}
                placeholder="https://"
                value={editing?.value ?? ''}
              />
            )}
            <DialogFooter>
              <Button type="submit">{label('ذخیره', 'Save')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
