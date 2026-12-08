'use client'

import { Pin, PinOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useOptimistic, useTransition } from 'react'

import { setProjectPinned } from '@/app/(app)/actions'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** Pin toggle on a project card: flips at once, saved on the account. */
export const PinButton: React.FC<{ pinned: boolean; projectId: number }> = ({ pinned, projectId }) => {
  const { t } = useI18n()
  const router = useRouter()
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
      onClick={() =>
        startTransition(async () => {
          setOptimistic(!optimistic)
          await setProjectPinned(projectId, !optimistic)
          router.refresh()
        })
      }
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
