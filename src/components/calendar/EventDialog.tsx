'use client'

import { Loader2, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { DuePicker } from '@/components/board/DuePicker'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/providers/I18n'

export type CalendarEventItem = {
  allDay: boolean
  createdBy: null | number
  description: null | string
  end: null | string
  holiday: boolean
  id: number
  /** Null: an app-wide entry (holidays), read-only here. */
  project: null | number
  start: string
  title: string
}

/** Adds an event, or shows and edits one. Every member edits; the server checks deletes too. */
export const EventDialog: React.FC<{
  canDelete: boolean
  canEdit: boolean
  /** The event being opened; absent for a new one. */
  event?: CalendarEventItem
  /** Start of a new event. */
  initialStart: string
  onClose: () => void
  projectId: number
}> = ({ canDelete, canEdit, event, initialStart, onClose, projectId }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [title, setTitle] = useState(event?.title ?? '')
  const [description, setDescription] = useState(event?.description ?? '')
  const [start, setStart] = useState(event?.start ?? initialStart)
  const [allDay, setAllDay] = useState(event?.allDay ?? true)
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const readOnly = !canEdit

  const send = async (path: string, method: string, body: unknown, done: string) => {
    setPending(true)
    try {
      const res = await fetch(`/api/calendar-events${path}`, {
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method,
      })
      const answer = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
      if (!res.ok) throw new Error(answer.errors?.[0]?.message || t('common.error'))
      toast.success(done)
      router.refresh()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
      setPending(false)
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || pending || readOnly) return
    // A moved start drags a later end along, keeping the event's length.
    const end =
      event?.end && start !== event.start
        ? new Date(Date.parse(event.end) + Date.parse(start) - Date.parse(event.start)).toISOString()
        : undefined
    const data = { allDay, description: description.trim() || null, end, start, title: title.trim() }
    if (event) void send(`/${event.id}`, 'PATCH', data, t('calendar.event.saved'))
    else void send('', 'POST', { ...data, kind: 'event', project: projectId }, t('calendar.event.saved'))
  }

  return (
    <Dialog onOpenChange={(open) => !open && !pending && onClose()} open>
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <DialogTitle className="text-start">
            {t(event ? 'calendar.event.title' : 'calendar.event.new')}
          </DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="event-title">{t('calendar.event.name')}</Label>
            <Input
              autoFocus={!event}
              className="h-11 rounded-xl text-base"
              dir="auto"
              id="event-title"
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
              readOnly={readOnly}
              value={title}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <DuePicker
              disabled={readOnly}
              kind="event"
              onChange={(value) => value && setStart(value)}
              value={start}
            />
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={allDay}
                disabled={readOnly}
                onCheckedChange={(v) => setAllDay(v === true)}
              />
              {t('calendar.event.allDay')}
            </label>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="event-description">{t('calendar.event.description')}</Label>
            <Textarea
              className="min-h-24 rounded-xl"
              dir="auto"
              id="event-description"
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
              readOnly={readOnly}
              value={description}
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {event && canDelete && (
              <Button
                className="me-auto h-11 rounded-xl text-destructive"
                disabled={pending}
                // A second press confirms.
                onClick={() =>
                  confirming
                    ? void send(`/${event.id}`, 'DELETE', null, t('calendar.event.deleted'))
                    : setConfirming(true)
                }
                type="button"
                variant="ghost"
              >
                <Trash2 aria-hidden className="size-4" />
                {t(confirming ? 'calendar.event.deleteConfirm' : 'calendar.event.delete')}
              </Button>
            )}
            <Button className="h-11 rounded-xl" onClick={onClose} type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
            {!readOnly && (
              <Button className="h-11 rounded-xl px-5" disabled={!title.trim() || pending} type="submit">
                {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
                {t('common.save')}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
