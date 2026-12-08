import type { MessageKey } from '@/lib/i18n/messages'

/** A card's priority (the `tasks.priority` select); `medium` is the default. */
export type Priority = 'high' | 'low' | 'medium' | 'urgent'

export const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low']

export const PRIORITY_RANK: Record<Priority, number> = { high: 1, low: 3, medium: 2, urgent: 0 }

/** Dot colour (lists, filters). */
export const PRIORITY_DOT: Record<Priority, string> = {
  high: 'bg-orange-500',
  low: 'bg-slate-400',
  medium: 'bg-sky-500',
  urgent: 'bg-rose-500',
}

/** Chip colours (card face, card form): tinted background and matching text. */
export const PRIORITY_CHIP: Record<Priority, string> = {
  high: 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
  low: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
  medium: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  urgent: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
}

/** Flag colours (the flag before a board card's title). */
export const PRIORITY_FLAG: Record<Priority, string> = {
  high: 'fill-orange-500 text-orange-500',
  low: 'fill-slate-400 text-slate-400',
  medium: 'fill-sky-500 text-sky-500',
  urgent: 'fill-rose-500 text-rose-500',
}

export const PRIORITY_LABEL: Record<Priority, MessageKey> = {
  high: 'ptasks.priority.high',
  low: 'ptasks.priority.low',
  medium: 'ptasks.priority.medium',
  urgent: 'ptasks.priority.urgent',
}

export const asPriority = (value: unknown): Priority =>
  PRIORITIES.includes(value as Priority) ? (value as Priority) : 'medium'
