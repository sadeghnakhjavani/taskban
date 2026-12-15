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
  easy: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  hard: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  medium: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
}

export const asDifficulty = (value: unknown): Difficulty =>
  DIFFICULTIES.includes(value as Exclude<Difficulty, ''>) ? (value as Difficulty) : ''
