/**
 * Every keyboard shortcut of the app, in one place: the key handler
 * (`components/shell/Shortcuts.tsx`) and the help (`/help`, the `?` window) both read it.
 *
 * Keys are matched by their physical position (`KeyboardEvent.code`), so they work the same on a
 * Persian keyboard layout.
 */
import type { MessageKey } from './i18n/messages'

/** `G` then one of these goes to a section. */
export const GO_KEYS: { code: string; href: string; key: string; label: MessageKey }[] = [
  { code: 'KeyD', href: '/', key: 'D', label: 'nav.dashboard' },
  { code: 'KeyP', href: '/projects', key: 'P', label: 'nav.projects' },
  { code: 'KeyT', href: '/tasks', key: 'T', label: 'nav.tasks' },
  { code: 'KeyM', href: '/meetings', key: 'M', label: 'nav.meetings' },
  { code: 'KeyE', href: '/team', key: 'E', label: 'nav.team' },
  { code: 'KeyR', href: '/radar', key: 'R', label: 'nav.radar' },
  { code: 'KeyC', href: '/calendar', key: 'C', label: 'nav.calendar' },
  { code: 'KeyW', href: '/whiteboards', key: 'W', label: 'nav.whiteboardMine' },
  { code: 'KeyN', href: '/notes', key: 'N', label: 'nav.notes' },
  { code: 'KeyI', href: '/mindmaps', key: 'I', label: 'nav.mindmaps' },
  { code: 'KeyU', href: '/me', key: 'U', label: 'me.open' },
  { code: 'KeyH', href: '/help', key: 'H', label: 'nav.help' },
]

/**
 * Keys that press (or focus) the element marked `data-shortcut="<action>"` on what is on screen:
 * the open window if there is one, otherwise the page. A page opts in by marking its element.
 */
export type TargetAction =
  | 'clear'
  | 'comment'
  | 'description'
  | 'layout'
  | 'new'
  | 'new-list'
  | 'panel'
  | 'search'
  | 'title'
  | 'today'

export const TARGET_KEYS: { action: TargetAction; code: string; shift?: boolean }[] = [
  { action: 'new', code: 'KeyN' },
  { action: 'new-list', code: 'KeyN', shift: true },
  { action: 'search', code: 'Slash' },
  { action: 'clear', code: 'KeyX' },
  { action: 'today', code: 'KeyT' },
  { action: 'panel', code: 'BracketLeft' },
  { action: 'layout', code: 'KeyL' },
  { action: 'title', code: 'KeyE' },
  { action: 'description', code: 'KeyD' },
  { action: 'comment', code: 'KeyM' },
]

export type Command =
  | { action: TargetAction; type: 'target' }
  | { href: string; type: 'go' }
  /** The nth tab (from 0) marked `data-shortcut="tab"`. */
  | { index: number; type: 'tab' }
  /** The previous or next item of a list marked `data-shortcut="item"`. */
  | { step: -1 | 1; type: 'item' }
  /** The previous or next period (a calendar's month). */
  | { step: -1 | 1; type: 'period' }
  | { type: 'goPrefix' | 'help' | 'invite' | 'language' | 'theme' | 'view' }

type KeyInput = { code: string; shiftKey: boolean }

/**
 * What a key press without Ctrl, ⌘ or Alt means. `going` is true right after `G`. With a window
 * open (`inDialog`) only the keys that act inside it count.
 */
export const commandFor = (
  { code, shiftKey }: KeyInput,
  { going, inDialog, rtl }: { going: boolean; inDialog: boolean; rtl: boolean },
): Command | null => {
  if (!inDialog) {
    if (going && !shiftKey) {
      const target = GO_KEYS.find((g) => g.code === code)
      if (target) return { href: target.href, type: 'go' }
    }
    if (shiftKey) {
      if (code === 'Slash') return { type: 'help' }
      if (code === 'KeyD') return { type: 'theme' }
      if (code === 'KeyL') return { type: 'language' }
      if (code === 'KeyI') return { type: 'invite' }
    } else {
      if (code === 'KeyG') return { type: 'goPrefix' }
      if (code === 'KeyV') return { type: 'view' }
      if (code === 'KeyJ') return { step: 1, type: 'item' }
      if (code === 'KeyK') return { step: -1, type: 'item' }
      // The arrow that points "back" is the right one in Persian.
      if (code === 'ArrowLeft') return { step: rtl ? 1 : -1, type: 'period' }
      if (code === 'ArrowRight') return { step: rtl ? -1 : 1, type: 'period' }
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code)
      if (digit) return { index: Number(digit[1]) - 1, type: 'tab' }
    }
  }
  const target = TARGET_KEYS.find((k) => k.code === code && Boolean(k.shift) === shiftKey)
  return target ? { action: target.action, type: 'target' } : null
}

/** One line of the help: keys pressed together, one after another (`then`) or either one (`or`). */
export type ShortcutLine = {
  keys: string[]
  label: MessageKey
  /** Filled into the label's `{name}`. */
  name?: MessageKey
  or?: boolean
  then?: boolean
}

export type ShortcutGroup = { items: ShortcutLine[]; title: MessageKey }

/** `Mod` is shown as ⌘ on Apple devices and Ctrl elsewhere. */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'shortcuts.group.general',
    items: [
      { keys: ['?'], label: 'shortcuts.help' },
      { keys: ['/'], label: 'shortcuts.search' },
      { keys: ['N'], label: 'shortcuts.new' },
      { keys: ['J', 'K'], label: 'shortcuts.item', or: true },
      { keys: ['Enter'], label: 'shortcuts.open' },
      { keys: ['X'], label: 'shortcuts.clear' },
      { keys: ['V'], label: 'shortcuts.view' },
      { keys: ['Shift', 'D'], label: 'shortcuts.theme' },
      { keys: ['Shift', 'L'], label: 'shortcuts.language' },
      { keys: ['Shift', 'I'], label: 'shortcuts.invite' },
      { keys: ['Esc'], label: 'shortcuts.close' },
      { keys: ['Mod', 'Enter'], label: 'shortcuts.submit' },
    ],
  },
  {
    title: 'shortcuts.group.go',
    items: GO_KEYS.map((g) => ({
      keys: ['G', g.key],
      label: 'shortcuts.go',
      name: g.label,
      then: true,
    })),
  },
  {
    title: 'shortcuts.group.project',
    items: [
      { keys: ['1 … 6'], label: 'shortcuts.tabs' },
      { keys: ['Space'], label: 'shortcuts.moveCard' },
    ],
  },
  {
    title: 'shortcuts.group.calendar',
    items: [
      { keys: ['←', '→'], label: 'shortcuts.period', or: true },
      { keys: ['T'], label: 'shortcuts.today' },
      { keys: ['V'], label: 'shortcuts.view' },
      { keys: ['['], label: 'shortcuts.panel' },
      { keys: ['N'], label: 'shortcuts.newOnDay' },
    ],
  },
  {
    title: 'shortcuts.group.card',
    items: [
      { keys: ['E'], label: 'shortcuts.card.title' },
      { keys: ['D'], label: 'shortcuts.card.description' },
      { keys: ['M'], label: 'shortcuts.card.comment' },
      { keys: ['Mod', 'S'], label: 'shortcuts.card.save' },
      { keys: ['Enter'], label: 'shortcuts.comment.send' },
      { keys: ['Shift', 'Enter'], label: 'shortcuts.comment.line' },
      { keys: ['@'], label: 'shortcuts.comment.mention' },
    ],
  },
  {
    title: 'shortcuts.group.notes',
    items: [
      { keys: ['N'], label: 'shortcuts.notes.new' },
      { keys: ['Shift', 'N'], label: 'shortcuts.notes.list' },
      { keys: ['L'], label: 'shortcuts.notes.layout' },
      { keys: ['Mod', 'Z'], label: 'shortcuts.undoDrawing' },
      { keys: ['Mod', 'Shift', 'Z'], label: 'shortcuts.redoDrawing' },
      { keys: ['Delete'], label: 'shortcuts.deleteDrawing' },
    ],
  },
  {
    title: 'shortcuts.group.mindmap',
    items: [
      { keys: ['Tab'], label: 'shortcuts.mindmap.child' },
      { keys: ['Enter'], label: 'shortcuts.mindmap.sibling' },
      { keys: ['Delete'], label: 'shortcuts.mindmap.delete' },
      { keys: ['Mod', 'Z'], label: 'shortcuts.mindmap.undo' },
      { keys: ['Mod', 'S'], label: 'shortcuts.mindmap.save' },
    ],
  },
  {
    title: 'shortcuts.group.whiteboard',
    items: [{ keys: ['?'], label: 'shortcuts.whiteboard.help' }],
  },
]
