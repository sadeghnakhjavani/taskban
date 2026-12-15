'use client'

import { Circle, CircleCheck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/**
 * The "done" circle of a task row, like the one on board cards: moves the card to done, or back to
 * doing, at once (optimistically). Any project member may; a card with no assignee and no
 * approver cannot be done (the server checks too).
 */
export const useTaskTick = ({
  canTick,
  completed,
  onChange,
  taskId,
}: {
  canTick: boolean
  completed: boolean
  onChange?: (completed: boolean) => void // eslint-disable-line no-unused-vars
  taskId: number
}) => {
  const { t } = useI18n()
  const router = useRouter()
  const [done, setDone] = useState(completed)
  const [busy, setBusy] = useState(false)
  useEffect(() => setDone(completed), [completed])

  const toggle = async () => {
    if (!canTick) {
      toast.info(t(done ? 'board.readOnly' : 'card.doneNeedsAssignee'))
      return
    }
    if (busy) return
    const next = !done
    setBusy(true)
    setDone(next)
    onChange?.(next)
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        body: JSON.stringify({ status: next ? 'done' : 'doing' }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'PATCH',
      })
      const body = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
      if (!res.ok) throw new Error(body.errors?.[0]?.message || t('common.error'))
      if (next) toast.success(t('card.ticked'))
      router.refresh()
    } catch (err) {
      setDone(!next)
      onChange?.(!next)
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return { busy, done, toggle }
}

export const TaskTick: React.FC<{
  canTick: boolean
  className?: string
  completed: boolean
  onChange?: (completed: boolean) => void // eslint-disable-line no-unused-vars
  taskId: number
}> = ({ canTick, className, completed, onChange, taskId }) => {
  const { t } = useI18n()
  const { busy, done, toggle } = useTaskTick({ canTick, completed, onChange, taskId })

  return (
    <button
      aria-label={t(done ? 'card.markOpen' : 'card.markDone')}
      aria-pressed={done}
      className={cn(
        'group/tick grid size-8 shrink-0 place-items-center rounded-full transition-colors',
        canTick ? 'cursor-pointer hover:bg-emerald-500/10' : 'cursor-not-allowed',
        className,
      )}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation()
        void toggle()
      }}
      title={t(canTick ? (done ? 'card.markOpen' : 'card.markDone') : 'card.doneNeedsAssignee')}
      type="button"
    >
      {done ? (
        <CircleCheck aria-hidden className="size-4 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <>
          <Circle
            aria-hidden
            className={cn('size-4 text-muted-foreground/60', canTick && 'group-hover/tick:hidden')}
          />
          <CircleCheck
            aria-hidden
            className="hidden size-4 text-emerald-600/70 group-hover/tick:block dark:text-emerald-400/70"
          />
        </>
      )}
    </button>
  )
}
