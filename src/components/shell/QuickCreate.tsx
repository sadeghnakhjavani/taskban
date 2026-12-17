'use client'

import { ArrowRight, BellRing, CheckSquare, ImagePlus, Network, NotebookPen, Pencil, PenTool, Plus, Signature, SquareCheckBig, Users, type LucideIcon } from 'lucide-react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import type { QuickCreateContext } from '@/app/(app)/quick-create/route'
import type { MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** What the menu makes (draw, image, list and text are kinds of note). */
export type QuickKind = 'draw' | 'image' | 'list' | 'meeting' | 'mindmap' | 'reminder' | 'task' | 'text' | 'whiteboard'

/** `kind: null` opens the kinds of note. */
type Item = { icon: LucideIcon; kind: null | QuickKind; label: MessageKey; tone: string }

// The forms are heavy, so they load when the menu first opens, not with every page.
const loadForm = () => import('./QuickCreateForm').then((m) => m.QuickCreateForm)
const QuickCreateForm = dynamic(loadForm, { ssr: false })

const ITEMS: Item[] = [
  { kind: 'mindmap', icon: Network, label: 'quick.mindmap', tone: 'bg-primary text-primary-foreground' },
  { kind: 'whiteboard', icon: PenTool, label: 'quick.whiteboard', tone: 'bg-primary text-primary-foreground' },
  { kind: null, icon: NotebookPen, label: 'quick.note', tone: 'bg-primary text-primary-foreground' },
  { kind: 'reminder', icon: BellRing, label: 'quick.reminder', tone: 'bg-primary text-primary-foreground' },
  { kind: 'meeting', icon: Users, label: 'quick.meeting', tone: 'bg-primary text-primary-foreground' },
  { kind: 'task', icon: SquareCheckBig, label: 'quick.task', tone: 'bg-primary text-primary-foreground' },
]

/** The note item above drills into these instead of opening a form straight away, since notes come in several types. */
const NOTE_TYPES: Item[] = [
  { kind: 'text', icon: Pencil, label: 'keep.newText', tone: 'bg-primary text-primary-foreground' },
  { kind: 'list', icon: CheckSquare, label: 'keep.newList', tone: 'bg-primary text-primary-foreground' },
  { kind: 'draw', icon: Signature, label: 'keep.newDrawing', tone: 'bg-primary text-primary-foreground' },
  { kind: 'image', icon: ImagePlus, label: 'keep.newWithImage', tone: 'bg-primary text-primary-foreground' },
]

/** Opens the menu from the mobile tab bar's centre button (its own trigger is desktop-only). */
export const QUICK_CREATE_EVENT = 'taskban:quick-create'

/**
 * A floating "+" in the bottom corner on desktop (the end side: the left in Farsi); on phones the
 * tab bar's centre button opens the same fan-out instead, so only the menu renders here, centred
 * above that bar. It fans out a task, a meeting, a reminder and a note (which drills into its own
 * text/list/drawing/image choice). Each opens its form over the current page, which stays put.
 */
export const QuickCreate: React.FC = () => {
  const { t } = useI18n()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [noteMenu, setNoteMenu] = useState(false)

  const [kind, setKind] = useState<null | QuickKind>(null)
  const [ctx, setCtx] = useState<null | QuickCreateContext>(null)

  // Fetched while the user is choosing, so the form is usually ready when they have.
  useEffect(() => {
    if (!open) return
    void loadForm()
    setCtx(null)
    const failed = () => {
      // A reminder and a mind map need nothing from here: their form stays.
      setKind((k) => {
        if (!k || k === 'reminder' || k === 'mindmap') return k
        toast.error(t('common.error'))
        return null
      })
    }
    fetch('/quick-create', { credentials: 'include' })
      .then(async (res) => (res.ok ? setCtx((await res.json()) as QuickCreateContext) : failed()))
      .catch(failed)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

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
      {kind && <QuickCreateForm ctx={ctx} kind={kind} onClose={() => setKind(null)} />}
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
          {items.map(({ icon: Icon, label, kind: itemKind, tone }, i) => (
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
                  if (!itemKind) return setNoteMenu(true)
                  closeAll()
                  setKind(itemKind)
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
          className="pointer-events-auto hidden size-14 cursor-pointer place-items-center rounded-2xl bg-primary text-primary-foreground shadow-[0_8px_24px_rgb(0_0_0/0.16)] transition-colors hover:bg-primary/90 lg:grid"
          onClick={() => (noteMenu ? setNoteMenu(false) : setOpen((o) => !o))}
          title={t('quick.new')}
          type="button"
        >
          <Plus aria-hidden className={cn('size-6 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]', open && !noteMenu && 'rotate-135')} />
        </button>
      </div>
    </>
  )
}
