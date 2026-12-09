'use client'

import { Pin, PinOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useOptimistic, useTransition } from 'react'
import { toast } from 'sonner'

import { setProjectPinned } from '@/app/(app)/actions'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { usePinOrder } from './PinnedFirst'

/** Pin toggle on a project card: flips at once, saved on the account. */
export const PinButton: React.FC<{
  /** Told of the change at once (and of its undoing), so a list can re-order before the server answers. */
  onChange?: (pinned: boolean) => void // eslint-disable-line no-unused-vars
  pinned: boolean
  projectId: number
}> = ({ onChange, pinned, projectId }) => {
  const { t } = useI18n()
  const router = useRouter()
  const reorder = usePinOrder()
  const [, startTransition] = useTransition()
  const [optimistic, setOptimistic] = useOptimistic(pinned)
  const label = t(optimistic ? 'card.unpin' : 'card.pin')

  return (
    <button
      aria-label={label}
      aria-pressed={optimistic}
      className={cn(
        'group/pin relative z-10 grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl transition-colors duration-200',
        optimistic
          ? 'bg-primary/10 text-primary hover:bg-primary/15'
          : 'text-muted-foreground/70 hover:bg-muted hover:text-foreground',
      )}
      onClick={() => {
        const next = !optimistic
        // Outside the transition, which would hold the update back until the save is done.
        onChange?.(next)
        reorder?.(projectId, next)
        startTransition(async () => {
          setOptimistic(next)
          try {
            await setProjectPinned(projectId, next)
            router.refresh()
          } catch {
            onChange?.(!next)
            reorder?.(projectId, !next)
            toast.error(t('common.error'))
          }
        })
      }}
      title={label}
      type="button"
    >
      {optimistic ? (
        <>
          <Pin aria-hidden className="size-4 fill-current group-hover/pin:hidden" />
          <PinOff aria-hidden className="hidden size-4 group-hover/pin:block" />
        </>
      ) : (
        <Pin aria-hidden className="size-4" />
      )}
    </button>
  )
}
