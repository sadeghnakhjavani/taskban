/** Client-safe shapes for the Keep-style notes page. */
import type { Drawing } from './drawing'
import type { Recurrence } from './recurrence'

export type NoteItem = { done: boolean; id: string; text: string }
export type NoteImage = { height: null | number; id: number; url: string; width: null | number }
export type NoteLink = {
  description: null | string
  hidden: boolean
  image: null | string
  siteName: null | string
  title: null | string
  url: string
}
export type NoteShare = { permission: 'edit' | 'view'; user: number }

export type NoteDTO = {
  archived: boolean
  canEdit: boolean
  color: string
  content: string
  createdAt: string
  /** Pen/stylus handwriting, or null. */
  drawing: Drawing | null
  id: number
  images: NoteImage[]
  isList: boolean
  items: NoteItem[]
  labels: number[]
  links: NoteLink[]
  mine: boolean
  order: number
  owner: number
  pinned: boolean
  reminderAt: null | string
  /** A repeating reminder's next time once `reminderAt` has passed (else `reminderAt`). */
  nextReminderAt: null | string
  recurrence: null | Recurrence
  shares: NoteShare[]
  title: string
  trashedAt: null | string
  updatedAt: string
}

export type NoteLabelDTO = { id: number; name: string }

/** What the client may change on a note. */
export type NotePatch = Partial<{
  archived: boolean
  color: string
  content: string
  drawing: Drawing | null
  images: number[]
  isList: boolean
  items: NoteItem[]
  labels: number[]
  order: number
  pinned: boolean
  recurrence: null | Recurrence
  reminderAt: null | string
  title: string
  trashed: boolean
}>

/** Keep's palette: [light, dark] background per color key. */
export const NOTE_PALETTE: Record<string, [string, string]> = {
  default: ['', ''],
  coral: ['#faafa8', '#77172e'],
  peach: ['#f39f76', '#692b17'],
  sand: ['#fff8b8', '#7c4a03'],
  mint: ['#e2f6d3', '#264d3b'],
  sage: ['#b4ddd3', '#0c625d'],
  fog: ['#d4e4ed', '#256377'],
  storm: ['#aeccdc', '#284255'],
  dusk: ['#d3bfdb', '#472e5b'],
  blossom: ['#f6e2dd', '#6c394f'],
  clay: ['#e9e3d4', '#4b443a'],
  chalk: ['#efeff1', '#232427'],
}
