import type { MessageKey } from '@/lib/i18n/messages'

/** A card's priority (the `tasks.priority` select); `medium` is the default. */
export type Priority = 'high' | 'low' | 'medium' | 'urgent'

export const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low']

export const PRIORITY_RANK: Record<Priority, number> = { high: 1, low: 3, medium: 2, urgent: 0 }

/** Dot colour (lists, filters). */
export const PRIORITY_DOT: Record<Priority, string> = {
  high: 'bg-warning',
  low: 'bg-foreground/20',
  medium: 'bg-foreground/40',
  urgent: 'bg-destructive',
}

/** Chip colours (card face, card form): tinted background and matching text. */
export const PRIORITY_CHIP: Record<Priority, string> = {
  high: 'bg-warning/12 text-warning-foreground',
  low: 'bg-muted text-muted-foreground',
  medium: 'bg-muted text-foreground',
  urgent: 'bg-destructive/12 text-destructive-foreground',
}

/** Flag colours (the flag before a board card's title). */
export const PRIORITY_FLAG: Record<Priority, string> = {
  high: 'fill-warning text-warning',
  low: 'fill-foreground/20 text-foreground/20',
  medium: 'fill-foreground/40 text-foreground/40',
  urgent: 'fill-destructive text-destructive',
}

export const PRIORITY_LABEL: Record<Priority, MessageKey> = {
  high: 'ptasks.priority.high',
  low: 'ptasks.priority.low',
  medium: 'ptasks.priority.medium',
  urgent: 'ptasks.priority.urgent',
}

export const asPriority = (value: unknown): Priority =>
  PRIORITIES.includes(value as Priority) ? (value as Priority) : 'medium'
