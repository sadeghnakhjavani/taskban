'use client'

import { Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import React, { useState } from 'react'

import { NewTaskDialog } from '@/components/board/NewTaskDialog'
import type { ReminderProject } from '@/components/calendar/MyCalendar'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** The Tasks page's header: its trash (on or off) and a new task, as on the meetings page. */
export const TasksActions: React.FC<{
  meId: number
  projects: ReminderProject[]
  trash: boolean
  trashCount: number
}> = ({ meId, projects, trash, trashCount }) => {
  const { digits, t } = useI18n()
  const [creating, setCreating] = useState(false)
  return (
    <div className="flex items-start gap-2 max-sm:hidden">
      <Button
        className="h-11 rounded-xl px-4 shadow-md shadow-primary/20"
        data-shortcut="new"
        onClick={() => setCreating(true)}
        type="button"
      >
        <Plus aria-hidden className="size-4" />
        {t('tasks.new')}
      </Button>
      <Button
        asChild
        className={cn(
          'h-11 rounded-xl px-3',
          trash && 'border-primary/40 bg-primary/10 text-primary',
        )}
        variant="outline"
      >
        <Link
          aria-pressed={trash}
          href={trash ? '/tasks' : '/tasks?view=trash'}
          title={t('list.trash')}
        >
          <Trash2 aria-hidden className="size-4" />
          {t('list.trash')}
          {trashCount > 0 && (
            <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
              {digits(String(trashCount))}
            </span>
          )}
        </Link>
      </Button>
      {creating && (
        <NewTaskDialog meId={meId} onClose={() => setCreating(false)} projects={projects} />
      )}
    </div>
  )
}

/** Phones: the new-task button, leading the toolbar row under the search (as on the whiteboards page). */
export const TasksPhoneNew: React.FC<{ meId: number; projects: ReminderProject[] }> = ({
  meId,
  projects,
}) => {
  const { t } = useI18n()
  const [creating, setCreating] = useState(false)
  return (
    <span className="contents sm:hidden">
      <Button
        className="h-9 rounded-xl px-4 shadow-md shadow-primary/20"
        onClick={() => setCreating(true)}
        type="button"
      >
        <Plus aria-hidden className="size-4" />
        {t('tasks.new')}
      </Button>
      {creating && (
        <NewTaskDialog meId={meId} onClose={() => setCreating(false)} projects={projects} />
      )}
    </span>
  )
}

/** Phones: the trash switch at the end of the toolbar row. */
export const TasksPhoneTrash: React.FC<{ trash: boolean; trashCount: number }> = ({
  trash,
  trashCount,
}) => {
  const { digits, t } = useI18n()
  return (
    <Button
      asChild
      className={cn(
        'h-9 rounded-xl px-3 sm:hidden',
        trash && 'border-primary/40 bg-primary/10 text-primary',
      )}
      variant="outline"
    >
      <Link
        aria-label={t('list.trash')}
        aria-pressed={trash}
        href={trash ? '/tasks' : '/tasks?view=trash'}
        title={t('list.trash')}
      >
        <Trash2 aria-hidden className="size-4" />
        {trashCount > 0 && (
          <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
            {digits(String(trashCount))}
          </span>
        )}
      </Link>
    </Button>
  )
}
