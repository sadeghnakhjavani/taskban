'use client'

import { Loader2 } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { meetingView, reminderView } from '@/app/(app)/itemActions'
import { CardLauncher } from '@/components/board/CardLauncher'
import { ReminderDialog, type ReminderItem } from '@/components/calendar/ReminderDialog'
import { MeetingDetail } from '@/components/meetings/MeetingDetail'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useI18n } from '@/providers/I18n'

import { OPEN_MEETING } from './openMeeting'

type Item = { at?: null | string; id: number; kind: 'card' | 'meeting' | 'reminder' }

/**
 * The item a link points to: a card (`/task/<id>`, `/projects/<id>?card=<id>`), a meeting
 * (`/meetings/<id>`) or a reminder (`/calendar?reminder=<id>`); null for any other link.
 */
export const itemOfLink = (url: URL): Item | null => {
  const task = /^\/task\/(\d+)$/.exec(url.pathname)
  if (task) return { id: Number(task[1]), kind: 'card' }
  const meeting = /^\/meetings\/(\d+)$/.exec(url.pathname)
  if (meeting) return { id: Number(meeting[1]), kind: 'meeting' }
  if (/^\/projects\/\d+$/.test(url.pathname)) {
    const id = Number(url.searchParams.get('card'))
    return id ? { id, kind: 'card' } : null
  }
  const id = url.pathname === '/calendar' ? Number(url.searchParams.get('reminder')) : 0
  return id ? { at: url.searchParams.get('at'), id, kind: 'reminder' } : null
}

/**
 * Opens cards, meetings and reminders over the page the user is on, instead of leaving it. The
 * hrefs stay real, so a new tab (middle or modified click) still works.
 */
export const ItemOverlay: React.FC = () => {
  const router = useRouter()
  const pathname = usePathname()
  const [item, setItem] = useState<Item | null>(null)
  /** A meeting form with unsaved changes. */
  const dirty = useRef(false)
  const { t } = useI18n()

  const open = useCallback(
    (next: Item) => {
      if (dirty.current && !window.confirm(t('meetings.closeConfirm'))) return
      dirty.current = false
      setItem(next)
    },
    [t],
  )

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element).closest?.('a[href]')
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download')) return
      if (link.isContentEditable) return
      const url = new URL(link.href, window.location.href)
      const next = url.origin === window.location.origin ? itemOfLink(url) : null
      // A meeting's own page moves to another session as a page.
      if (!next || (next.kind === 'meeting' && /^\/meetings\/\d+$/.test(window.location.pathname) && !link.closest('[role="dialog"]')))
        return
      // Next's <Link> leaves a prevented click alone.
      event.preventDefault()
      // A comment link: the card's comments read the anchor from the address.
      if (url.hash) window.history.replaceState(window.history.state, '', url.hash)
      open(next)
    }
    const onMeeting = (event: Event) => open({ id: (event as CustomEvent<number>).detail, kind: 'meeting' })
    document.addEventListener('click', onClick, true)
    window.addEventListener(OPEN_MEETING, onMeeting)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener(OPEN_MEETING, onMeeting)
    }
  }, [open])

  // A link inside the dialog that goes to another page takes the dialog away.
  useEffect(() => {
    dirty.current = false
    setItem(null)
  }, [pathname])

  const close = () => {
    if (window.location.hash.startsWith('#comment-'))
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    dirty.current = false
    setItem(null)
    router.refresh()
  }

  if (!item) return null
  if (item.kind === 'card') return <CardLauncher key={item.id} onClose={close} taskId={item.id} />
  if (item.kind === 'reminder') return <ReminderOverlay at={item.at ?? null} id={item.id} key={item.id} onClose={close} />
  return (
    <MeetingOverlay
      id={item.id}
      key={item.id}
      onClose={() => {
        if (!dirty.current || window.confirm(t('meetings.closeConfirm'))) close()
      }}
      onDeleted={close}
      onDirty={(value) => {
        dirty.current = value
      }}
    />
  )
}

/** Loads an item for the overlay; closes with an error when it cannot be read. */
function useLoaded<T>(load: () => Promise<null | T>, onFail: () => void) {
  const { t } = useI18n()
  const [data, setData] = useState<null | T>(null)
  const reload = useCallback(() => {
    const fail = () => {
      toast.error(t('common.error'))
      onFail()
    }
    load()
      .then((result) => (result ? setData(result) : fail()))
      .catch(fail)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(reload, [reload])
  return [data, reload] as const
}

const spinner = <Loader2 aria-hidden className="mx-auto my-8 size-6 animate-spin text-primary" />

const MeetingOverlay: React.FC<{
  id: number
  onClose: () => void
  onDeleted: () => void
  onDirty: (value: boolean) => void
}> = ({ id, onClose, onDeleted, onDirty }) => {
  const { dir, t } = useI18n()
  const [meeting, reload] = useLoaded(() => meetingView(id), onDeleted)
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent aria-describedby={undefined} className="rounded-3xl pt-12 sm:max-w-5xl" dir={dir}>
        <DialogTitle className="sr-only">{meeting?.meeting.title ?? t('quick.meeting')}</DialogTitle>
        <div className="min-w-0">
          {meeting ? (
            <MeetingDetail {...meeting} overlay={{ close: onDeleted, dirty: onDirty, reload }} />
          ) : (
            spinner
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

const ReminderOverlay: React.FC<{ at: null | string; id: number; onClose: () => void }> = ({
  at,
  id,
  onClose,
}) => {
  const [reminder] = useLoaded<ReminderItem>(() => reminderView(id, at), onClose)
  if (!reminder) return null
  return (
    <ReminderDialog
      canDelete={!reminder.holiday}
      canEdit={!reminder.holiday}
      initialStart={reminder.start}
      onClose={onClose}
      reminder={reminder}
    />
  )
}
