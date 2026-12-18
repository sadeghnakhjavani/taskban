'use client'

import { Loader2, Repeat, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { DuePicker } from '@/components/board/DuePicker'
import {
  CREATE_DIALOG,
  CreateBody,
  CreateField,
  CreateFooter,
  CreateHeader,
  CreateTitle,
} from '@/components/shell/CreateForm'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { describeRecurrence, sameRule, type Recurrence } from '@/lib/recurrence'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { textDir } from '@/utilities/textDir'

export type ReminderItem = {
  allDay: boolean
  createdBy: null | number
  description: null | string
  end: null | string
  /** Removed occurrences of a repeating reminder. */
  exceptions: string[]
  holiday: boolean
  id: number
  /** Unused: reminders are personal now (kept so older stored mentions still read). */
  mentions: number[]
  /** Set only on reminders made inside a project before reminders became personal. */
  project: null | number
  recurrence: null | Recurrence
  /** The stored start (first occurrence); `start` is this occurrence's. */
  seriesStart: string
  start: string
  title: string
}

/** Adds a personal reminder, or shows and edits one. Only its owner sees it; the server checks too. */
export const ReminderDialog: React.FC<{
  canDelete: boolean
  canEdit: boolean
  /** Start of a new reminder. */
  initialStart: string
  onClose: () => void
  /** The reminder being opened; absent for a new one. */
  reminder?: ReminderItem
}> = ({ canDelete, canEdit, initialStart, onClose, reminder }) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const [title, setTitle] = useState(reminder?.title ?? '')
  const [description, setDescription] = useState(reminder?.description ?? '')
  const [start, setStart] = useState(reminder?.start ?? initialStart)
  const [allDay, setAllDay] = useState(reminder?.allDay ?? true)
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [rule, setRule] = useState<null | Recurrence>(reminder?.recurrence ?? null)
  /** A repeating reminder asks which occurrences a save or delete is for. */
  const [scope, setScope] = useState<null | 'delete' | 'save'>(null)
  const repeating = Boolean(reminder?.recurrence)
  const readOnly = !canEdit

  /** Runs the requests in order; any failure stops there and is shown. */
  const send = async (requests: [path: string, method: string, body: unknown][], done: string) => {
    setPending(true)
    try {
      for (const [path, method, body] of requests) {
        const res = await fetch(`/api/project-reminders${path}`, {
          body: body ? JSON.stringify(body) : undefined,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          method,
        })
        const answer = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
        if (!res.ok) throw new Error(answer.errors?.[0]?.message || t('common.error'))
      }
      toast.success(done)
      router.refresh()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
      setPending(false)
    }
  }

  const save = (only: 'all' | 'this') => {
    if (!title.trim() || pending || readOnly) return
    setScope(null)
    const saved = t('calendar.reminder.saved')
    const shift = reminder ? Date.parse(start) - Date.parse(reminder.start) : 0
    // A moved start drags a later end along, keeping the reminder's length.
    const end =
      reminder?.end && shift ? new Date(Date.parse(reminder.end) + shift).toISOString() : undefined
    const data = {
      allDay,
      description: description.trim() || null,
      end,
      title: title.trim(),
    }
    if (!reminder)
      return void send(
        [['', 'POST', { ...data, kind: 'reminder', recurrence: rule, start }]],
        saved,
      )
    if (!repeating)
      return void send([[`/${reminder.id}`, 'PATCH', { ...data, recurrence: rule, start }]], saved)
    if (only === 'this')
      // This occurrence leaves the series and becomes a reminder of its own.
      return void send(
        [
          [`/${reminder.id}`, 'PATCH', { exceptions: [...reminder.exceptions, reminder.start] }],
          [
            '',
            'POST',
            {
              ...data,
              end: reminder.end ? (end ?? reminder.end) : null,
              kind: 'reminder',
              recurrence: null,
              start,
            },
          ],
        ],
        saved,
      )
    // The whole series moves by as much as this occurrence did.
    const seriesStart = new Date(Date.parse(reminder.seriesStart) + shift).toISOString()
    const seriesEnd =
      reminder.end && shift
        ? new Date(
            Date.parse(reminder.seriesStart) +
              (Date.parse(reminder.end) - Date.parse(reminder.start)) +
              shift,
          ).toISOString()
        : undefined
    void send(
      [
        [
          `/${reminder.id}`,
          'PATCH',
          { ...data, end: seriesEnd, recurrence: rule, start: seriesStart },
        ],
      ],
      saved,
    )
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || pending || readOnly) return
    // Changing the rule itself always applies to the whole series.
    if (repeating && sameRule(rule, reminder!.recurrence)) setScope('save')
    else save('all')
  }

  const remove = (only: 'all' | 'this') => {
    if (!reminder) return
    setScope(null)
    const deleted = t('calendar.reminder.deleted')
    if (only === 'this')
      void send(
        [[`/${reminder.id}`, 'PATCH', { exceptions: [...reminder.exceptions, reminder.start] }]],
        deleted,
      )
    else void send([[`/${reminder.id}`, 'DELETE', null]], deleted)
  }

  return (
    <Dialog onOpenChange={(open) => !open && !pending && onClose()} open>
      <DialogContent aria-describedby={undefined} className={CREATE_DIALOG} dir={dir}>
        <form
          className="flex max-h-[92dvh] flex-col max-sm:max-h-[calc(var(--sheet-h,92dvh)-1.25rem)]"
          noValidate
          onSubmit={submit}
        >
          <DialogTitle className="sr-only">
            {t(reminder ? 'calendar.reminder.title' : 'calendar.reminder.new')}
          </DialogTitle>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <CreateHeader>
              <CreateTitle
                autoFocus={!reminder}
                label={t('calendar.reminder.name')}
                onChange={setTitle}
                placeholder={t('calendar.reminder.name')}
                readOnly={readOnly}
                value={title}
              />
              <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
                <CreateField label={t('calendar.reminder.date')}>
                  <DuePicker
                    disabled={readOnly}
                    kind="event"
                    onChange={(value) => value && setStart(value)}
                    repeat={{ onChange: setRule, value: rule }}
                    value={start}
                  />
                </CreateField>
                <CreateField label={t('calendar.reminder.allDay')}>
                  <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs font-semibold">
                    <Checkbox
                      checked={allDay}
                      disabled={readOnly}
                      onCheckedChange={(v) => setAllDay(v === true)}
                      aria-label={t('calendar.reminder.allDay')}
                    />
                  </label>
                </CreateField>
              </div>
              {rule && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                  <Repeat aria-hidden className="size-3.5" />
                  {describeRecurrence(
                    rule,
                    reminder && repeating ? reminder.seriesStart : start,
                    locale,
                    t,
                  )}
                </p>
              )}
            </CreateHeader>
            <CreateBody>
              <CreateField label={t('calendar.reminder.description')}>
                <Textarea
                  aria-label={t('calendar.reminder.description')}
                  className="min-h-24 rounded-xl"
                  dir={textDir(description) ?? dir}
                  id="reminder-description"
                  maxLength={2000}
                  onChange={(e) => setDescription(e.target.value)}
                  readOnly={readOnly}
                  value={description}
                />
              </CreateField>
              {scope && (
                <ScopeChoice
                  onCancel={() => setScope(null)}
                  onPick={(only) => (scope === 'save' ? save(only) : remove(only))}
                  title={t(scope === 'save' ? 'repeat.scope.edit' : 'repeat.scope.delete')}
                />
              )}
            </CreateBody>
          </div>
          {!scope && (
            <CreateFooter
              disabled={!title.trim() || readOnly}
              onCancel={onClose}
              pending={pending}
              submit={t(reminder ? 'common.save' : 'calendar.reminder.create')}
            >
              {reminder && canDelete && (
                <Button
                  className="h-11 rounded-xl text-destructive max-sm:size-12 max-sm:p-0 sm:me-auto"
                  disabled={pending}
                  // A second press confirms; a repeating one asks which occurrences.
                  onClick={() =>
                    repeating
                      ? setScope('delete')
                      : confirming
                        ? remove('all')
                        : setConfirming(true)
                  }
                  type="button"
                  variant="ghost"
                >
                  <Trash2 aria-hidden className="size-4" />
                  <span className={cn(!confirming && 'max-sm:hidden')}>
                    {t(confirming ? 'calendar.reminder.deleteConfirm' : 'calendar.reminder.delete')}
                  </span>
                </Button>
              )}
            </CreateFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** "Only this one" or "all of them", for a change to one occurrence of a repeating item. */
export const ScopeChoice: React.FC<{
  following?: boolean
  onCancel: () => void
  onPick: (only: 'all' | 'this') => void // eslint-disable-line no-unused-vars
  title: string
}> = ({ following, onCancel, onPick, title }) => {
  const { t } = useI18n()
  return (
    <div className="tb-rise flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Repeat aria-hidden className="size-4 text-primary" />
        {title}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-10 rounded-xl"
          onClick={() => onPick('this')}
          type="button"
          variant="outline"
        >
          {t('repeat.scope.this')}
        </Button>
        <Button className="h-10 rounded-xl" onClick={() => onPick('all')} type="button">
          {t(following ? 'repeat.scope.following' : 'repeat.scope.all')}
        </Button>
        <Button
          className="ms-auto h-10 rounded-xl"
          onClick={onCancel}
          type="button"
          variant="ghost"
        >
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
