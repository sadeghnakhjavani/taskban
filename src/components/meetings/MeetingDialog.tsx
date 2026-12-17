'use client'

import { Loader2, MapPin, Repeat, SquareArrowOutUpRight, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { DuePicker } from '@/components/board/DuePicker'
import { PeoplePicker, type Person } from '@/components/shell/PeoplePicker'
import {
  CREATE_DIALOG,
  CreateBody,
  CreateField,
  CreateFooter,
  CreateHeader,
  CreateTitle,
} from '@/components/shell/CreateForm'
import { ProjectLabel } from '@/components/shell/ProjectAvatar'
import { Button } from '@/components/ui/button'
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
import {
  makeMeetingRecurring,
  seriesInfo,
  stopSeries,
  updateMeetingSeries,
  type SeriesInfo,
} from '@/app/(app)/seriesActions'
import { ScopeChoice } from '@/components/calendar/ReminderDialog'
import type { MeetingRow } from '@/lib/meetingTypes'
import { describeRecurrence, sameRule, type Recurrence } from '@/lib/recurrence'
import { openMeeting } from '@/components/shell/openMeeting'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** Meeting lengths offered, in minutes. */
const DURATIONS = [15, 30, 45, 60, 90, 120, 180]

export type MeetingProject = {
  avatarUrl?: null | string
  color?: null | string
  id: number
  name: string
}
/** A workspace a meeting can be moved to, with its people and the user's projects there. */
export type MeetingWorkspace = {
  id: number
  name: string
  people: Person[]
  projects: MeetingProject[]
}

/** Sends a meeting change to the API; throws the server's message. */
export const saveMeeting = async (
  id: null | number,
  data: unknown,
  method = id ? 'PATCH' : 'POST',
) => {
  const res = await fetch(`/api/meetings${id ? `/${id}` : ''}`, {
    body: data ? JSON.stringify(data) : undefined,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method,
  })
  const answer = (await res.json().catch(() => ({}))) as {
    doc?: { id: number }
    errors?: { message?: string }[]
  }
  if (!res.ok) throw new Error(answer.errors?.[0]?.message || 'error')
  return answer.doc
}

/** A meeting's title, time, length, place, project and attendees: new, or edited. */
export const MeetingDialog: React.FC<{
  canDelete?: boolean
  /** Start of a new meeting. */
  initialStart?: string
  meId: number
  meeting?: MeetingRow
  onClose: () => void
  /** Called after deleting, instead of going to the meetings page. */
  onDeleted?: () => void
  people: Person[]
  projects: MeetingProject[]
  /** A new meeting leaves the user on this page (with a link to its own) instead of opening it. */
  stay?: boolean
  workspaceId: number
  /** Offers moving the meeting between these (for those who may delete it) and links its page. */
  workspaces?: MeetingWorkspace[]
}> = ({
  canDelete,
  initialStart,
  meId,
  meeting,
  onClose,
  onDeleted,
  stay,
  workspaceId,
  workspaces,
  ...own
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const firstStart = () => {
    if (initialStart) return initialStart
    // The next whole hour.
    const d = new Date()
    d.setHours(d.getHours() + 1, 0, 0, 0)
    return d.toISOString()
  }
  const [title, setTitle] = useState(meeting?.title ?? '')
  const [start, setStart] = useState(meeting?.start ?? firstStart)
  const [duration, setDuration] = useState(() =>
    meeting?.end
      ? Math.max(15, Math.round((Date.parse(meeting.end) - Date.parse(meeting.start)) / 60000))
      : 60,
  )
  const [location, setLocation] = useState(meeting?.location ?? '')
  const [project, setProject] = useState<null | number>(meeting?.project ?? null)
  const [attendees, setAttendees] = useState<number[]>(
    meeting?.attendees.map((a) => a.user) ?? [meId],
  )
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [workspace, setWorkspace] = useState(workspaceId)
  // Repeat: the rule chosen here and the meeting's series (its rule changes with its managers only).
  const [rule, setRule] = useState<null | Recurrence>(null)
  const [series, setSeries] = useState<null | SeriesInfo>(null)
  const [askScope, setAskScope] = useState(false)
  useEffect(() => {
    if (!meeting?.series) return
    let live = true
    void seriesInfo(meeting.series).then((info) => {
      if (!live || !info) return
      setSeries(info)
      setRule(info.active ? info.rule : null)
    })
    return () => {
      live = false
    }
  }, [meeting?.series])
  const savedRule = series?.active ? series.rule : null
  const chosen = workspaces?.find((w) => w.id === workspace)
  const people = chosen?.people ?? own.people
  const projects = chosen?.projects ?? own.projects
  const moved = workspace !== workspaceId

  const moveTo = (id: number) => {
    const next = workspaces?.find((w) => w.id === id)
    if (!next) return
    const ids = new Set(next.people.map((p) => p.id))
    setWorkspace(id)
    // The project belongs to a workspace; going back restores it.
    setProject(id === workspaceId ? (meeting?.project ?? null) : null)
    const from =
      id === workspaceId ? (meeting?.attendees.map((a) => a.user) ?? attendees) : attendees
    setAttendees(from.filter((user) => ids.has(user)))
  }

  const durationLabel = (n: number) => {
    const h = Math.floor(n / 60)
    const m = n % 60
    return [
      h ? t('meetings.duration.hour', { n: h }) : '',
      m ? t('meetings.duration.min', { n: m }) : '',
    ]
      .filter(Boolean)
      .join(' ')
  }
  const durations = DURATIONS.includes(duration)
    ? DURATIONS
    : [...DURATIONS, duration].sort((a, b) => a - b)

  const submit = async (e: React.FormEvent | null, scope?: 'all' | 'this') => {
    e?.preventDefault()
    if (!title.trim() || pending) return
    const ruleChanged = !sameRule(rule, savedRule)
    // This meeting's own fields changed: for this one only, or this and the following?
    const before = meeting && [
      meeting.title,
      meeting.start,
      meeting.end,
      meeting.location,
      meeting.project,
      meeting.attendees.map((a) => a.user),
    ]
    const after = [
      title.trim(),
      start,
      new Date(Date.parse(start) + duration * 60000).toISOString(),
      location.trim(),
      project,
      attendees,
    ]
    const templateChanged = !!series?.active && JSON.stringify(before) !== JSON.stringify(after)
    if (!scope && templateChanged && series?.canManage && !ruleChanged) return setAskScope(true)
    setAskScope(false)
    setPending(true)
    const kept = new Map(meeting?.attendees.map((a) => [a.user, a.present]))
    const data = {
      attendees: attendees.map((user) => ({ present: kept.get(user) ?? false, user })),
      end: new Date(Date.parse(start) + duration * 60000).toISOString(),
      location: location.trim(),
      project,
      start,
      title: title.trim(),
      ...(!meeting || moved ? { workspace } : {}),
    }
    try {
      const doc = await saveMeeting(meeting?.id ?? null, data)
      const check = (result: { error?: string }) => {
        if (result.error) throw new Error(result.error)
      }
      const id = meeting?.id ?? doc?.id
      if (id) {
        if (series?.active && !rule) check(await stopSeries(series.id))
        else if (rule && (ruleChanged || !series?.active))
          check(await makeMeetingRecurring(id, rule))
        else if (series?.active && scope === 'all')
          check(await updateMeetingSeries(series.id, { fromMeetingId: id }))
      }
      toast.success(
        t('meetings.saved'),
        stay && doc
          ? {
              action: {
                label: t('meetings.openPage'),
                onClick: () => openMeeting(doc.id),
              },
            }
          : undefined,
      )
      if (!meeting && doc && !stay) openMeeting(doc.id)
      router.refresh()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error && err.message !== 'error' ? err.message : t('common.error'))
      setPending(false)
    }
  }

  const remove = async () => {
    if (!meeting) return
    if (!confirming) return setConfirming(true)
    setPending(true)
    try {
      await saveMeeting(meeting.id, { trashedAt: new Date().toISOString() }, 'PATCH')
      toast.success(t('list.trash.moved'))
      if (onDeleted) onDeleted()
      else router.push('/meetings')
      router.refresh()
      onClose()
    } catch {
      toast.error(t('common.error'))
      setPending(false)
    }
  }

  return (
    <Dialog onOpenChange={(open) => !open && !pending && onClose()} open>
      <DialogContent aria-describedby={undefined} className={CREATE_DIALOG} dir={dir}>
        <form className="flex max-h-[92dvh] flex-col max-sm:max-h-[calc(92dvh-1.25rem-var(--kb,0px))]" noValidate onSubmit={submit}>
          <DialogTitle className="sr-only">
            {t(meeting ? 'meetings.edit' : 'meetings.new')}
          </DialogTitle>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <CreateHeader>
              <CreateTitle
                autoFocus={!meeting}
                label={t('meetings.form.title')}
                onChange={setTitle}
                placeholder={t('meetings.form.title')}
                value={title}
              />
              {/* The properties as chips under captions, like the card form: project, start, length. */}
              <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
                <CreateField label={t('meetings.form.project')}>
                  <Select
                    onValueChange={(v) => setProject(v === 'none' ? null : Number(v))}
                    value={project ? String(project) : 'none'}
                  >
                    <SelectTrigger
                      aria-label={t('meetings.form.project')}
                      className="mb-0 h-8 min-w-32 rounded-full max-sm:h-7"
                      dir={dir}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent dir={dir}>
                      <SelectItem value="none">{t('meetings.form.project.none')}</SelectItem>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          <ProjectLabel {...p} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </CreateField>
                <CreateField label={t('meetings.form.start')}>
                  <DuePicker
                    kind="event"
                    onChange={(value) => value && setStart(value)}
                    repeat={
                      !series?.active || series.canManage
                        ? { onChange: setRule, value: rule }
                        : undefined
                    }
                    value={start}
                  />
                </CreateField>
                <CreateField label={t('meetings.form.duration')}>
                  <Select onValueChange={(v) => setDuration(Number(v))} value={String(duration)}>
                    <SelectTrigger
                      aria-label={t('meetings.form.duration')}
                      className="mb-0 h-8 min-w-28 rounded-full max-sm:h-7"
                      dir={dir}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent dir={dir}>
                      {durations.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {durationLabel(n)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </CreateField>
              </div>
              {rule && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                  <Repeat aria-hidden className="size-3.5" />
                  {describeRecurrence(rule, start, locale, t)}
                </p>
              )}
            </CreateHeader>
            <CreateBody>
              {meeting && canDelete && workspaces && workspaces.length > 1 && (
                <CreateField label={t('meetings.form.workspace')}>
                  <div className="flex w-full flex-col gap-2">
                    <Select onValueChange={(v) => moveTo(Number(v))} value={String(workspace)}>
                      <SelectTrigger
                        aria-label={t('meetings.form.workspace')}
                        className="mb-0 h-10 rounded-xl"
                        dir={dir}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent dir={dir}>
                        {workspaces.map((w) => (
                          <SelectItem key={w.id} value={String(w.id)}>
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {moved && (
                      <p className="text-xs leading-6 text-muted-foreground">
                        {t('meetings.form.workspace.hint')}
                      </p>
                    )}
                  </div>
                </CreateField>
              )}
              <CreateField label={t('meetings.form.location')}>
                <div className="relative w-full">
                  <MapPin
                    aria-hidden
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    aria-label={t('meetings.form.location')}
                    className="h-11 rounded-xl ps-9"
                    dir={location ? 'auto' : dir}
                    id="meeting-location"
                    maxLength={500}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder={t('meetings.form.location.hint')}
                    value={location}
                  />
                </div>
              </CreateField>
              <CreateField label={t('meetings.form.attendees')}>
                <div className="w-full">
                  <PeoplePicker
                    empty={t('meetings.form.attendees.add')}
                    label={t('meetings.form.attendees')}
                    meId={meId}
                    onChange={setAttendees}
                    people={people}
                    value={attendees}
                  />
                </div>
              </CreateField>
              {meeting && workspaces && (
                <Link
                  className="flex min-h-9 w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  href={`/meetings/${meeting.id}`}
                >
                  <SquareArrowOutUpRight aria-hidden className="size-4" />
                  {t('meetings.openPage')}
                </Link>
              )}
              {askScope && (
                <ScopeChoice
                  following
                  onCancel={() => setAskScope(false)}
                  onPick={(only) => void submit(null, only)}
                  title={t('repeat.scope.edit')}
                />
              )}
            </CreateBody>
          </div>
          <CreateFooter
            disabled={!title.trim()}
            onCancel={onClose}
            pending={pending}
            submit={t(meeting ? 'common.save' : 'meetings.create')}
          >
            {meeting && canDelete && (
              <Button
                className="h-11 rounded-xl text-destructive max-sm:size-12 max-sm:p-0 sm:me-auto"
                disabled={pending}
                onClick={remove}
                type="button"
                variant="ghost"
              >
                <Trash2 aria-hidden className="size-4" />
                <span className={cn(!confirming && 'max-sm:hidden')}>
                  {t(confirming ? 'meetings.deleteConfirm' : 'meetings.delete')}
                </span>
              </Button>
            )}
          </CreateFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
