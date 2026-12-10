'use client'

import { Loader2, Trash2 } from 'lucide-react'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/providers/I18n'

export type ReminderItem = {
  allDay: boolean
  createdBy: null | number
  description: null | string
  end: null | string
  holiday: boolean
  id: number
  /** People to remind (they are notified). */
  mentions: number[]
  /** Null: an app-wide entry (holidays), read-only here. */
  project: null | number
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
}> = ({ canDelete, canEdit, initialStart, meId, members, onClose, projectId, projects, reminder }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [title, setTitle] = useState(reminder?.title ?? '')
  const [description, setDescription] = useState(reminder?.description ?? '')
  const [start, setStart] = useState(reminder?.start ?? initialStart)
  const [allDay, setAllDay] = useState(reminder?.allDay ?? true)
  const [mentions, setMentions] = useState<number[]>(reminder?.mentions ?? [])
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [project, setProject] = useState(projectId)
  const people = projects?.find((p) => p.id === project)?.members ?? members
  const readOnly = !canEdit

  const send = async (path: string, method: string, body: unknown, done: string) => {
    setPending(true)
    try {
      const res = await fetch(`/api/project-reminders${path}`, {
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
    // A moved start drags a later end along, keeping the reminder's length.
    const end =
      reminder?.end && start !== reminder.start
        ? new Date(Date.parse(reminder.end) + Date.parse(start) - Date.parse(reminder.start)).toISOString()
        : undefined
    const data = { allDay, description: description.trim() || null, end, mentions, start, title: title.trim() }
    const moved = project !== projectId ? { project } : {}
    if (reminder) void send(`/${reminder.id}`, 'PATCH', { ...data, ...moved }, t('calendar.reminder.saved'))
    else void send('', 'POST', { ...data, kind: 'reminder', project: projectId }, t('calendar.reminder.saved'))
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
                <SelectTrigger aria-label={t('calendar.reminder.project')} className="h-10 rounded-xl" dir={dir}>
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
              dir={description ? 'auto' : dir}
              id="reminder-description"
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
              readOnly={readOnly}
              value={description}
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {reminder && canDelete && (
              <Button
                className="me-auto h-11 rounded-xl text-destructive"
                disabled={pending}
                // A second press confirms.
                onClick={() =>
                  confirming
                    ? void send(`/${reminder.id}`, 'DELETE', null, t('calendar.reminder.deleted'))
                    : setConfirming(true)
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
