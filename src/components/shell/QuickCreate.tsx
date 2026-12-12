'use client'

import { BellRing, NotebookPen, Plus, SquareCheckBig, Users, type LucideIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'

import type { MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const ITEMS: { href: string; icon: LucideIcon; label: MessageKey; tone: string }[] = [
  { href: '/notes?new=1', icon: NotebookPen, label: 'quick.note', tone: 'bg-amber-500 text-white' },
  { href: '/calendar?new=reminder', icon: BellRing, label: 'quick.reminder', tone: 'bg-rose-500 text-white' },
  { href: '/calendar?new=meeting', icon: Users, label: 'quick.meeting', tone: 'bg-orange-500 text-white' },
  { href: '/calendar?new=task', icon: SquareCheckBig, label: 'quick.task', tone: 'bg-primary text-primary-foreground' },
]

/**
 * A floating "+" in the bottom corner (the end side: the left in Farsi). It fans out a task, a
 * meeting, a reminder and a note, each opening its own create flow.
 */
export const QuickCreate: React.FC = () => {
  const { t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      {open && <div aria-hidden className="fixed inset-0 z-40 bg-background/50 backdrop-blur-[1px]" onClick={() => setOpen(false)} />}
      <div className="fixed bottom-5 end-5 z-50 flex flex-col items-end gap-3">
        <ul aria-hidden={!open} className="flex flex-col items-end gap-3">
          {ITEMS.map(({ href, icon: Icon, label, tone }, i) => (
            <li
              key={label}
              className={cn(
                'origin-bottom-right transition-all duration-200 ease-out',
                open ? 'translate-y-0 scale-100 opacity-100' : 'pointer-events-none translate-y-4 scale-75 opacity-0',
              )}
              // The nearest item comes out first.
              style={{ transitionDelay: open ? `${(ITEMS.length - 1 - i) * 45}ms` : '0ms' }}
            >
              <button
                className="flex h-12 cursor-pointer items-center gap-2.5 rounded-full border bg-card ps-2 pe-5 text-sm font-semibold shadow-lg transition-colors hover:border-primary/40 hover:bg-muted"
                onClick={() => {
                  setOpen(false)
                  router.push(href)
                }}
                tabIndex={open ? 0 : -1}
                type="button"
              >
                <span className={cn('grid size-8 place-items-center rounded-full', tone)}>
                  <Icon aria-hidden className="size-4" />
                </span>
                {t(label)}
              </button>
            </li>
          ))}
        </ul>
        <button
          aria-expanded={open}
          aria-label={t('quick.new')}
          className="grid size-14 cursor-pointer place-items-center rounded-2xl bg-primary text-primary-foreground shadow-xl transition-transform hover:scale-105 active:scale-95"
          onClick={() => setOpen((o) => !o)}
          title={t('quick.new')}
          type="button"
        >
          <Plus aria-hidden className={cn('size-6 transition-transform duration-200', open && 'rotate-135')} />
        </button>
      </div>
    </>
  )
}
