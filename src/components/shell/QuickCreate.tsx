'use client'

import { ArrowRight, BellRing, CheckSquare, ImagePlus, Network, NotebookPen, Pencil, PenTool, Plus, Signature, SquareCheckBig, Users, type LucideIcon } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'

import type { MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

type Item = { href: string; icon: LucideIcon; label: MessageKey; tone: string }

const ITEMS: Item[] = [
  { href: '/mindmaps?new=1', icon: Network, label: 'quick.mindmap', tone: 'bg-fuchsia-500 text-white' },
  { href: '/whiteboards?new=1', icon: PenTool, label: 'quick.whiteboard', tone: 'bg-teal-500 text-white' },
  { href: '', icon: NotebookPen, label: 'quick.note', tone: 'bg-amber-500 text-white' },
  { href: '/calendar?new=reminder', icon: BellRing, label: 'quick.reminder', tone: 'bg-rose-500 text-white' },
  { href: '/calendar?new=meeting', icon: Users, label: 'quick.meeting', tone: 'bg-orange-500 text-white' },
  { href: '/calendar?new=task', icon: SquareCheckBig, label: 'quick.task', tone: 'bg-primary text-primary-foreground' },
]

/** The note item above drills into these instead of navigating straight away, since notes come in several types. */
const NOTE_TYPES: Item[] = [
  { href: '/notes?new=text', icon: Pencil, label: 'keep.newText', tone: 'bg-amber-500 text-white' },
  { href: '/notes?new=list', icon: CheckSquare, label: 'keep.newList', tone: 'bg-amber-500 text-white' },
  { href: '/notes?new=draw', icon: Signature, label: 'keep.newDrawing', tone: 'bg-amber-500 text-white' },
  { href: '/notes?new=image', icon: ImagePlus, label: 'keep.newWithImage', tone: 'bg-amber-500 text-white' },
]

/** Opens the menu from the mobile tab bar's centre button (its own trigger is desktop-only). */
export const QUICK_CREATE_EVENT = 'taskban:quick-create'

/**
 * A floating "+" in the bottom corner on desktop (the end side: the left in Farsi); on phones the
 * tab bar's centre button opens the same fan-out instead, so only the menu renders here, centred
 * above that bar. It fans out a task, a meeting, a reminder and a note (which drills into its own
 * text/list/drawing/image choice).
 */
export const QuickCreate: React.FC = () => {
  const { t } = useI18n()
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [noteMenu, setNoteMenu] = useState(false)

  const closeAll = () => {
    setOpen(false)
    setNoteMenu(false)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeAll()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    const onEvent = () => setOpen(true)
    window.addEventListener(QUICK_CREATE_EVENT, onEvent)
    return () => window.removeEventListener(QUICK_CREATE_EVENT, onEvent)
  }, [])

  // A board or a mind map fills the whole screen with its own toolbar.
  if (/^\/(whiteboards|mindmaps)\/[^/]+/.test(pathname)) return null

  const items = noteMenu ? NOTE_TYPES : ITEMS

  return (
    <>
      {open && <div aria-hidden className="fixed inset-0 z-40 bg-background/50 backdrop-blur-[1px]" onClick={closeAll} />}
      <div className="pointer-events-none fixed inset-x-0 bottom-32 z-50 flex flex-col items-center gap-3 lg:inset-x-auto lg:end-5 lg:bottom-5 lg:items-end">
        <ul aria-hidden={!open} className="flex flex-col items-center gap-3 lg:items-end">
          {noteMenu && (
            <li className="pointer-events-auto origin-bottom transition-all duration-200 ease-out lg:origin-bottom-right" style={{ transitionDelay: open ? `${items.length * 45}ms` : '0ms' }}>
              <button
                className="flex h-12 cursor-pointer items-center gap-2.5 rounded-full border bg-card ps-2 pe-5 text-sm font-semibold shadow-lg transition-colors hover:border-primary/40 hover:bg-muted"
                onClick={() => setNoteMenu(false)}
                tabIndex={open ? 0 : -1}
                type="button"
              >
                <span className="grid size-8 place-items-center rounded-full bg-muted">
                  <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
                </span>
                {t('quick.back')}
              </button>
            </li>
          )}
          {items.map(({ href, icon: Icon, label, tone }, i) => (
            <li
              key={label}
              className={cn(
                'origin-bottom transition-all duration-200 ease-out lg:origin-bottom-right',
                open ? 'pointer-events-auto translate-y-0 scale-100 opacity-100' : 'pointer-events-none translate-y-4 scale-75 opacity-0',
              )}
              // The nearest item comes out first.
              style={{ transitionDelay: open ? `${(items.length - 1 - i) * 45}ms` : '0ms' }}
            >
              <button
                className="flex h-12 cursor-pointer items-center gap-2.5 rounded-full border bg-card ps-2 pe-5 text-sm font-semibold shadow-lg transition-colors hover:border-primary/40 hover:bg-muted"
                onClick={() => {
                  if (!noteMenu && !href) setNoteMenu(true)
                  else {
                    closeAll()
                    router.push(href)
                  }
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
          className="pointer-events-auto hidden size-14 cursor-pointer place-items-center rounded-2xl bg-primary text-primary-foreground shadow-xl transition-transform hover:scale-105 active:scale-95 lg:grid"
          onClick={() => (noteMenu ? setNoteMenu(false) : setOpen((o) => !o))}
          title={t('quick.new')}
          type="button"
        >
          <Plus aria-hidden className={cn('size-6 transition-transform duration-200', open && !noteMenu && 'rotate-135')} />
        </button>
      </div>
    </>
  )
}
