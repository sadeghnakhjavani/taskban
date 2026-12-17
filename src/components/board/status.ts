import type { TaskStatus } from '@/hooks/taskban/taskApproval'

export type { TaskStatus }

/** The fixed board columns, in order. */
export const STATUSES: readonly TaskStatus[] = ['todo', 'doing', 'done']

/** Greys, told apart by shade and label; mid-range so both themes and white text on them work. */
export const STATUS_COLOR: Record<TaskStatus, string> = {
  doing: '#525252',
  done: '#6b6b6b',
  todo: '#858585',
}

export const STATUS_LABEL = {
  doing: 'status.doing',
  done: 'status.done',
  todo: 'status.todo',
} as const satisfies Record<TaskStatus, string>

export const asStatus = (value: unknown): TaskStatus =>
  value === 'doing' || value === 'done' ? value : 'todo'
