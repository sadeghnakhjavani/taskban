'use client'

import { Loader2, RotateCcw, Trash2, XCircle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  deleteTaskForever,
  emptyTaskTrash,
  restoreTask,
} from '@/app/(app)/taskTrashActions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { daysLeft } from '@/lib/personalTrash'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import type { ProjectTask } from './ProjectTasks'

/** Restore and delete-forever for one trashed card, run with a toast and a refresh. */
const useTrashRun = () => {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<null | string>(null)
  const run = (key: string, action: () => Promise<{ error?: string }>, ok: string, then?: () => void) => {
    setBusy(key)
    start(async () => {
      const result = await action()
      setBusy(null)
      if (result.error) return void toast.error(result.error || t('common.error'))
      toast.success(ok)
      then?.()
      router.refresh()
    })
  }
  return { busy, pending, run }
}

/** "29 days left" for a trashed card. */
export const TrashLeft: React.FC<{ trashedAt?: null | string }> = ({ trashedAt }) => {
  const { digits, t } = useI18n()
  if (!trashedAt) return null
  return (
    <span className="text-xs whitespace-nowrap text-muted-foreground">
      {t('list.trash.daysLeft', { n: digits(String(daysLeft(trashedAt))) })}
    </span>
  )
}

const iconButton =
  'relative z-10 grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors disabled:cursor-wait'

/**
 * Restore / delete-forever for a trashed card (its creator or a project admin): icon buttons at
 * the end of a row, like every other trash list, or full buttons in the card's dialog (`lg`).
 */
export const TrashRowActions: React.FC<{ onDone?: () => void; size?: 'lg' | 'sm'; task: ProjectTask }> = ({
  onDone,
  size = 'sm',
  task,
}) => {
  const { t } = useI18n()
  const { busy, pending, run } = useTrashRun()
  const big = size === 'lg'
  if (!task.canManage)
    return big ? <span className="text-xs text-muted-foreground">{t('tasks.trash.readOnly')}</span> : null
  const restore = () => run(`r${task.id}`, () => restoreTask(task.id), t('tasks.trash.restored'), onDone)
  const purge = () => {
    if (window.confirm(t('tasks.trash.purgeConfirm')))
      run(`p${task.id}`, () => deleteTaskForever(task.id), t('tasks.trash.purged'), onDone)
  }
  const spin = <Loader2 aria-hidden className="size-4 animate-spin" />
  if (!big)
    return (
      <span className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <button
          aria-label={t('list.restore')}
          className={cn(iconButton, 'hover:bg-primary/10 hover:text-primary')}
          disabled={pending}
          onClick={restore}
          title={t('list.restore')}
          type="button"
        >
          {busy === `r${task.id}` ? spin : <RotateCcw aria-hidden className="size-4" />}
        </button>
        <button
          aria-label={t('list.deleteForever')}
          className={cn(iconButton, 'hover:bg-destructive/10 hover:text-destructive')}
          disabled={pending}
          onClick={purge}
          title={t('list.deleteForever')}
          type="button"
        >
          {busy === `p${task.id}` ? spin : <XCircle aria-hidden className="size-4" />}
        </button>
      </span>
    )
  return (
    <span className="flex items-center gap-2">
      <Button className="h-10 flex-1 rounded-xl" disabled={pending} onClick={restore} type="button" variant="outline">
        {busy === `r${task.id}` ? spin : <RotateCcw aria-hidden className="size-4" />}
        {t('list.restore')}
      </Button>
      <Button className="h-10 flex-1 rounded-xl" disabled={pending} onClick={purge} type="button" variant="destructive">
        {busy === `p${task.id}` ? spin : <XCircle aria-hidden className="size-4" />}
        {t('list.deleteForever')}
      </Button>
    </span>
  )
}

/** A trashed card, opened from the trash list: what it was, how long it stays, and its actions. */
export const TrashedTaskDialog: React.FC<{ onClose: () => void; projectName?: string; task: ProjectTask }> = ({
  onClose,
  projectName,
  task,
}) => {
  const { dir } = useI18n()
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <DialogTitle className="text-start leading-7 [overflow-wrap:anywhere]">{task.title}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-start">
            {projectName && <span>{projectName}</span>}
            <TrashLeft trashedAt={task.trashedAt} />
          </DialogDescription>
        </DialogHeader>
        <TrashRowActions onDone={onClose} size="lg" task={task} />
      </DialogContent>
    </Dialog>
  )
}

/** Deletes for good every card here the user may delete. */
export const EmptyTaskTrashButton: React.FC<{ projectIds: number[] }> = ({ projectIds }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      className="flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-wait"
      disabled={pending}
      onClick={() =>
        window.confirm(t('list.trash.emptyConfirm')) &&
        start(async () => {
          const result = await emptyTaskTrash(projectIds)
          if (result.error) return void toast.error(result.error)
          router.refresh()
        })
      }
      type="button"
    >
      {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
      <span className="max-sm:sr-only">{t('list.trash.emptyAll')}</span>
    </button>
  )
}
