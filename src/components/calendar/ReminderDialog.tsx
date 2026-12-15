'use client'

import { Loader2, Repeat, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { DuePicker } from '@/components/board/DuePicker'
import { PeoplePicker, type Person } from '@/components/shell/PeoplePicker'
import { ProjectLabel } from '@/components/shell/ProjectAvatar'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
  /** People to remind (they are notified). */
  mentions: number[]
  /** Null: an app-wide entry (holidays), read-only here. */
  project: null | number
  recurrence: null | Recurrence
  /** The stored start (first occurrence); `start` is this occurrence's. */
  seriesStart: string
  start: string
  title: string
}

/** A project a reminder can be moved to. */
export type ReminderTarget = {
  avatarUrl: null | string
  color: null | string
  id: number
  members: Person[]
  name: string
}

/** Adds a reminder, or shows and edits one. Every member edits; the server checks deletes too. */
export const ReminderDialog: React.FC<{
  canDelete: boolean
  canEdit: boolean
  /** Start of a new reminder. */
  initialStart: string
  meId: number
  members: Person[]
  onClose: () => void
  projectId: number
  /** Offers moving the reminder to one of these (for those who may delete it). */
  projects?: ReminderTarget[]
  /** The reminder being opened; absent for a new one. */
  reminder?: ReminderItem
}> = ({
  canDelete,
  canEdit,
  initialStart,
  meId,
  members,
  onClose,
  projectId,
  projects,
  reminder,
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const [title, setTitle] = useState(reminder?.title ?? '')
  const [description, setDescription] = useState(reminder?.description ?? '')
  const [start, setStart] = useState(reminder?.start ?? initialStart)
  const [allDay, setAllDay] = useState(reminder?.allDay ?? true)
  const [mentions, setMentions] = useState<number[]>(reminder?.mentions ?? [])
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [project, setProject] = useState(projectId)
  const [rule, setRule] = useState<null | Recurrence>(reminder?.recurrence ?? null)
  /** A repeating reminder asks which occurrences a save or delete is for. */
  const [scope, setScope] = useState<null | 'delete' | 'save'>(null)
  const repeating = Boolean(reminder?.recurrence)
  const people = projects?.find((p) => p.id === project)?.members ?? members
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
      mentions,
      title: title.trim(),
    }
    const moved = project !== projectId ? { project } : {}
    if (!reminder)
      return void send(
        [['', 'POST', { ...data, kind: 'reminder', project: projectId, recurrence: rule, start }]],
        saved,
      )
    if (!repeating)
      return void send(
        [[`/${reminder.id}`, 'PATCH', { ...data, ...moved, recurrence: rule, start }]],
        saved,
      )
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
              project,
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
          { ...data, ...moved, end: seriesEnd, recurrence: rule, start: seriesStart },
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
      <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <DialogTitle className="text-start">
            {t(reminder ? 'calendar.reminder.title' : 'calendar.reminder.new')}
          </DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="reminder-title">{t('calendar.reminder.name')}</Label>
            <Input
              autoFocus={!reminder}
              className="h-11 rounded-xl text-base"
              dir={title ? 'auto' : dir}
              id="reminder-title"
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
              readOnly={readOnly}
              value={title}
            />
          </div>
          {reminder && canDelete && !readOnly && projects && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t('calendar.reminder.project')}</span>
              <Select
                onValueChange={(v) => {
                  const next = Number(v)
                  const ids = new Set(projects.find((p) => p.id === next)?.members.map((m) => m.id))
                  setProject(next)
                  setMentions((all) => all.filter((id) => ids.has(id)))
                }}
                value={String(project)}
              >
                <SelectTrigger
                  aria-label={t('calendar.reminder.project')}
                  className="h-10 rounded-xl"
                  dir={dir}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir={dir}>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      <ProjectLabel avatarUrl={p.avatarUrl} color={p.color} name={p.name} />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <DuePicker
              disabled={readOnly}
              kind="event"
              onChange={(value) => value && setStart(value)}
              repeat={{ onChange: setRule, value: rule }}
              value={start}
            />
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={allDay}
                disabled={readOnly}
                onCheckedChange={(v) => setAllDay(v === true)}
              />
              {t('calendar.reminder.allDay')}
            </label>
          </div>
          {rule && (
            <p className="-mt-2 flex items-center gap-1.5 text-xs font-medium text-primary">
              <Repeat aria-hidden className="size-3.5" />
              {describeRecurrence(
                rule,
                reminder && repeating ? reminder.seriesStart : start,
                locale,
                t,
              )}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('calendar.reminder.mentions')}</span>
            <PeoplePicker
              disabled={readOnly}
              empty={t('calendar.reminder.mentions.add')}
              label={t('calendar.reminder.mentions')}
              meId={meId}
              onChange={setMentions}
              people={people}
              value={mentions}
            />
            <p className="text-xs text-muted-foreground">{t('calendar.reminder.mentions.hint')}</p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="reminder-description">{t('calendar.reminder.description')}</Label>
            <Textarea
              className="min-h-24 rounded-xl"
              dir={textDir(description) ?? dir}
              id="reminder-description"
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
              readOnly={readOnly}
              value={description}
            />
          </div>
          {scope && (
            <ScopeChoice
              onCancel={() => setScope(null)}
              onPick={(only) => (scope === 'save' ? save(only) : remove(only))}
              title={t(scope === 'save' ? 'repeat.scope.edit' : 'repeat.scope.delete')}
            />
          )}
          <div className={cn('flex flex-wrap items-center justify-end gap-2', scope && 'hidden')}>
            {reminder && canDelete && (
              <Button
                className="me-auto h-11 rounded-xl text-destructive"
                disabled={pending}
                // A second press confirms; a repeating one asks which occurrences.
                onClick={() =>
                  repeating ? setScope('delete') : confirming ? remove('all') : setConfirming(true)
                }
                type="button"
                variant="ghost"
              >
                <Trash2 aria-hidden className="size-4" />
                {t(confirming ? 'calendar.reminder.deleteConfirm' : 'calendar.reminder.delete')}
              </Button>
            )}
            <Button className="h-11 rounded-xl" onClick={onClose} type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
            {!readOnly && (
              <Button
                className="h-11 rounded-xl px-5"
                disabled={!title.trim() || pending}
                type="submit"
              >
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
