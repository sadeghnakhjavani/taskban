import type { TaskStatus } from '@/hooks/taskban/taskApproval'

export type { TaskStatus }

/** The fixed board columns, in order. */
export const STATUSES: readonly TaskStatus[] = ['todo', 'doing', 'done']

export const STATUS_COLOR: Record<TaskStatus, string> = {
  doing: '#3b82f6',
  done: '#10b981',
  todo: '#64748b',
}

export const STATUS_LABEL = {
  doing: 'status.doing',
  done: 'status.done',
  todo: 'status.todo',
} as const satisfies Record<TaskStatus, string>

export const asStatus = (value: unknown): TaskStatus =>
  value === 'doing' || value === 'done' ? value : 'todo'
