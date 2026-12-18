import type { MessageKey } from '@/lib/i18n/messages'

/** How hard a card is (the `tasks.difficulty` select); empty until set. */
export type Difficulty = '' | 'easy' | 'hard' | 'medium'

export const DIFFICULTIES: Exclude<Difficulty, ''>[] = ['easy', 'medium', 'hard']

export const DIFFICULTY_LABEL: Record<Exclude<Difficulty, ''>, MessageKey> = {
  easy: 'card.difficulty.easy',
  hard: 'card.difficulty.hard',
  medium: 'card.difficulty.medium',
}

export const DIFFICULTY_CHIP: Record<Exclude<Difficulty, ''>, string> = {
  easy: 'bg-muted text-muted-foreground',
  hard: 'bg-warning/12 text-warning-foreground',
  medium: 'bg-muted text-foreground',
}

export const asDifficulty = (value: unknown): Difficulty =>
  DIFFICULTIES.includes(value as Exclude<Difficulty, ''>) ? (value as Difficulty) : ''
