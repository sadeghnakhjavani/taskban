'use client'

import { Loader2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { type CardContext, cardContext } from '@/app/(app)/cardActions'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { CardDialog } from './CardDialog'

const listColor = (color: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'

/**
 * Opens a card's form right where the user is (a task list, not the board): loads the card's
 * project context first, then shows the same form the board uses.
 */
export const CardLauncher: React.FC<{ onClose: () => void; taskId: number }> = ({
  onClose,
  taskId,
}) => {
  const { t } = useI18n()
  const [ctx, setCtx] = useState<CardContext | null>(null)

  useEffect(() => {
    let live = true
    cardContext(taskId)
      .then((result) => {
        if (!live) return
        if (result) setCtx(result)
        else {
          toast.error(t('common.error'))
          onClose()
        }
      })
      .catch(() => {
        if (!live) return
        toast.error(t('common.error'))
        onClose()
      })
    return () => {
      live = false
    }
  }, [taskId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!ctx)
    return (
      <Dialog onOpenChange={(open) => !open && onClose()} open>
        <DialogContent
          className="grid w-auto place-items-center rounded-3xl p-8"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">{t('card.edit.title')}</DialogTitle>
          <Loader2 aria-hidden className="size-6 animate-spin text-primary" />
        </DialogContent>
      </Dialog>
    )

  return (
    <CardDialog
      canEdit={ctx.canEdit}
      canManageLabels={ctx.canManageLabels}
      canTick={ctx.canTick}
      labels={ctx.labels}
      list={{ color: listColor(ctx.list.color), id: ctx.list.id, title: ctx.list.title }}
      meId={ctx.meId}
      members={ctx.members}
      onOpenChange={(open) => !open && onClose()}
      projectId={ctx.projectId}
      taskId={ctx.taskId}
    />
  )
}

/** A task row (rendered on the server) that opens its card in place when clicked. */
export const OpenCardButton: React.FC<{
  children: React.ReactNode
  className?: string
  taskId: number
}> = ({ children, className, taskId }) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        className={cn('w-full cursor-pointer text-start', className)}
        onClick={() => setOpen(true)}
        type="button"
      >
        {children}
      </button>
      {open && <CardLauncher onClose={() => setOpen(false)} taskId={taskId} />}
    </>
  )
}
