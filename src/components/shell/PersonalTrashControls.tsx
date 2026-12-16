'use client'

import { Info, Loader2, RotateCcw, Trash2, XCircle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useTransition } from 'react'
import { toast } from 'sonner'

import {
  deletePersonalForever,
  emptyPersonalTrash,
  setPersonalTrashed,
} from '@/app/(app)/personalTrashActions'
import { PERSONAL_TRASH_DAYS, type PersonalKind } from '@/lib/personalTrash'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const iconButton =
  'relative z-10 grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors disabled:cursor-wait'

/** The trash actions of one item as functions, for menus (the icon buttons below use them too). */
export const usePersonalTrash = (kind: PersonalKind, id: number) => {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = (job: () => Promise<{ error?: string }>, message?: string) =>
    start(async () => {
      const result = await job()
      if (result.error) return void toast.error(result.error)
      if (message) toast(message)
      router.refresh()
    })
  return {
    moveToTrash: () =>
      start(async () => {
        const result = await setPersonalTrashed(kind, id, true)
        if (result.error) return void toast.error(result.error)
        router.refresh()
        toast(t('list.trash.moved'), {
          action: {
            label: t('keep.undo'),
            onClick: () => void setPersonalTrashed(kind, id, false).then(() => router.refresh()),
          },
          duration: 6000,
        })
      }),
    pending,
    removeForever: () =>
      window.confirm(t('list.deleteForeverConfirm')) && run(() => deletePersonalForever(kind, id)),
    restore: () => run(() => setPersonalTrashed(kind, id, false), t('keep.restored')),
  }
}

/** Moves an item to the trash (with an undo in the toast). */
export const TrashButton: React.FC<{ id: number; kind: PersonalKind }> = ({ id, kind }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      aria-label={t('list.trash.move')}
      className={cn(iconButton, 'hover:bg-destructive/10 hover:text-destructive')}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await setPersonalTrashed(kind, id, true)
          if (result.error) return void toast.error(result.error)
          router.refresh()
          toast(t('list.trash.moved'), {
            action: {
              label: t('keep.undo'),
              onClick: () => void setPersonalTrashed(kind, id, false).then(() => router.refresh()),
            },
            duration: 6000,
          })
        })
      }
      title={t('list.trash.move')}
      type="button"
    >
      {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
    </button>
  )
}

/** In the trash: bring an item back, or delete it for good. */
export const TrashRowActions: React.FC<{ id: number; kind: PersonalKind }> = ({ id, kind }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = (job: () => Promise<{ error?: string }>, message?: string) =>
    start(async () => {
      const result = await job()
      if (result.error) return void toast.error(result.error)
      if (message) toast(message)
      router.refresh()
    })
  return (
    <span className="flex items-center gap-1">
      <button
        aria-label={t('list.restore')}
        className={cn(iconButton, 'hover:bg-primary/10 hover:text-primary')}
        disabled={pending}
        onClick={() => run(() => setPersonalTrashed(kind, id, false), t('keep.restored'))}
        title={t('list.restore')}
        type="button"
      >
        <RotateCcw aria-hidden className="size-4" />
      </button>
      <button
        aria-label={t('list.deleteForever')}
        className={cn(iconButton, 'hover:bg-destructive/10 hover:text-destructive')}
        disabled={pending}
        onClick={() => window.confirm(t('list.deleteForeverConfirm')) && run(() => deletePersonalForever(kind, id))}
        title={t('list.deleteForever')}
        type="button"
      >
        <XCircle aria-hidden className="size-4" />
      </button>
    </span>
  )
}

/** Deletes everything in the trash. */
export const EmptyTrashButton: React.FC<{ kind: PersonalKind; workspaceId?: number }> = ({ kind, workspaceId }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      className="flex h-9 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-wait"
      disabled={pending}
      onClick={() =>
        window.confirm(t('list.trash.emptyConfirm')) &&
        start(async () => {
          const result = await emptyPersonalTrash(kind, workspaceId)
          if (result.error) return void toast.error(result.error)
          router.refresh()
        })
      }
      type="button"
    >
      {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
      {t('list.trash.emptyAll')}
    </button>
  )
}

/** Over a trash list: how long things stay there. */
export const TrashNote: React.FC = () => {
  const { digits, t } = useI18n()
  return (
    <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
      <Info aria-hidden className="size-3.5 shrink-0" />
      {t('list.trash.note', { n: digits(String(PERSONAL_TRASH_DAYS)) })}
    </p>
  )
}
