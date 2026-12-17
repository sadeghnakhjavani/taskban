'use client'

import {
  ArrowLeft,
  CalendarClock,
  Check,
  ExternalLink,
  FileText,
  FolderKanban,
  ListChecks,
  ListTodo,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Save,
  SquareArrowOutUpRight,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { CardLauncher } from '@/components/board/CardLauncher'
import { formatLongDay } from '@/components/board/DuePicker'
import { STATUS_COLOR, STATUS_LABEL, asStatus } from '@/components/board/status'
import { Avatar } from '@/components/shell/Avatar'
import type { Person } from '@/components/shell/PeoplePicker'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatNumber } from '@/lib/i18n/messages'
import { type MeetingActionItem, meetingPhase, type MeetingRow } from '@/lib/meetingTypes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { textDir } from '@/utilities/textDir'

import { MeetingDialog, type MeetingProject, saveMeeting } from './MeetingDialog'
import { SeriesNav } from './SeriesNav'
import { PhaseBadge, useTimeRange } from './MeetingsView'
import { ShareMeeting } from './ShareMeeting'

type LinkedTask = { id: number; status: string; title: string }

const isUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim())

/** A meeting note: right-to-left while empty in Persian, then following what is typed. */
const NoteText: React.FC<{
  onChange: (text: string) => void
  placeholder: string
  rows: number
  value: string
}> = ({ onChange, placeholder, rows, value }) => {
  const { dir } = useI18n()
  return (
    <Textarea
      className="min-h-32 resize-y rounded-xl border-transparent bg-muted/40 text-[0.9375rem] leading-8 focus-visible:border-input focus-visible:bg-background"
      dir={textDir(value) ?? dir}
      maxLength={50000}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      value={value}
    />
  )
}

/**
 * One meeting: when and where, agenda before and minutes after, action items (tasks of its
 * project when it has one) and attendance. Changes wait for the Save button (the browser warns
 * before leaving with unsaved ones).
 */
export const MeetingDetail: React.FC<{
  canDelete: boolean
  meId: number
  meeting: MeetingRow
  /** Set when the meeting shows in a dialog over another page. */
  overlay?: { close: () => void; dirty: (value: boolean) => void; reload: () => void }
  people: Person[]
  projectMembers: number[]
  projects: MeetingProject[]
  /** The public link's token (null: not shared). */
  shareToken: null | string
  tasks: LinkedTask[]
  workspaceName: string
}> = ({
  canDelete,
  meId,
  meeting,
  overlay,
  people,
  projectMembers,
  projects,
  shareToken,
  tasks,
  workspaceName,
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const range = useTimeRange()
  const [now, setNow] = useState<null | number>(null)
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  const [editing, setEditing] = useState(false)
  const [agendaText, setAgendaText] = useState(meeting.agenda)
  const [minutesText, setMinutesText] = useState(meeting.minutes)
  const [items, setItems] = useState<MeetingActionItem[]>(meeting.actionItems)
  const [attendees, setAttendees] = useState(meeting.attendees)
  const [guests, setGuests] = useState(meeting.guests)
  const [draft, setDraft] = useState('')
  const [guestDraft, setGuestDraft] = useState('')
  const [busy, setBusy] = useState<null | string>(null)
  const [openTask, setOpenTask] = useState<null | number>(null)
  // A fresh copy from the server (after saving) replaces the form.
  const reset = () => {
    setAgendaText(meeting.agenda)
    setMinutesText(meeting.minutes)
    setItems(meeting.actionItems)
    setAttendees(meeting.attendees)
    setGuests(meeting.guests)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reset, [meeting])

  const person = (id: null | number) => people.find((p) => p.id === id)
  const project = projects.find((p) => p.id === meeting.project)
  const taskById = new Map(tasks.map((task) => [task.id, task]))
  const phase = now === null ? 'upcoming' : meetingPhase(meeting, now)
  const digits = (n: number) => formatNumber(n, locale)

  const strip = (list: MeetingActionItem[]) =>
    list.map(({ assignee, done, dueDate, id, task, text }) => ({
      assignee,
      done,
      dueDate,
      id,
      task,
      text,
    }))
  const form = (list = items) => ({
    actionItems: strip(list),
    agenda: agendaText,
    attendees,
    guests: guests.map((name) => ({ name })),
    minutes: minutesText,
  })
  const saved = {
    actionItems: strip(meeting.actionItems),
    agenda: meeting.agenda,
    attendees: meeting.attendees,
    guests: meeting.guests.map((name) => ({ name })),
    minutes: meeting.minutes,
  }
  const dirty = JSON.stringify(form()) !== JSON.stringify(saved)

  useEffect(() => overlay?.dirty(dirty), [dirty]) // eslint-disable-line react-hooks/exhaustive-deps

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  /** Saves the whole form (with `list` as the action items when given). */
  const save = async (list = items, key = 'save'): Promise<boolean> => {
    setBusy(key)
    try {
      await saveMeeting(meeting.id, form(list))
      router.refresh()
      overlay?.reload()
      return true
    } catch (err) {
      toast.error(err instanceof Error && err.message !== 'error' ? err.message : t('common.error'))
      return false
    } finally {
      setBusy(null)
    }
  }
  const saveItems = (next: MeetingActionItem[]) => setItems(next)

  const addItem = () => {
    const text = draft.trim()
    if (!text) return
    setDraft('')
    saveItems([...items, { assignee: null, done: false, dueDate: null, task: null, text }])
  }

  /** Makes the item a task of the project, then saves the form with the link. */
  const makeTask = async (index: number) => {
    const item = items[index]!
    if (!meeting.project) return
    setBusy(`task${index}`)
    try {
      const res = await fetch('/api/tasks', {
        body: JSON.stringify({
          assignees: item.assignee && projectMembers.includes(item.assignee) ? [item.assignee] : [],
          dueDate: item.dueDate,
          project: meeting.project,
          status: 'todo',
          title: item.text,
        }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      const answer = (await res.json().catch(() => ({}))) as {
        doc?: { id: number }
        errors?: { message?: string }[]
      }
      if (!res.ok || !answer.doc) throw new Error(answer.errors?.[0]?.message || t('common.error'))
      const next = items.map((it, i) => (i === index ? { ...it, task: answer.doc!.id } : it))
      setItems(next)
      if (await save(next, `task${index}`)) toast.success(t('meetings.actions.taskMade'))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
      setBusy(null)
    }
  }

  const togglePresent = (user: number) =>
    setAttendees(attendees.map((a) => (a.user === user ? { ...a, present: !a.present } : a)))
  const setGuestList = (next: string[]) => setGuests(next)

  const card = 'flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5'
  const heading = (Icon: React.ElementType, title: string, extra?: React.ReactNode) => (
    <h2 className="flex items-center gap-2 text-base font-semibold">
      <span className="grid size-8 place-items-center rounded-lg bg-muted text-foreground">
        <Icon aria-hidden className="size-4" />
      </span>
      {title}
      {extra}
    </h2>
  )

  const agenda = (
    <section className={card} key="agenda">
      {heading(ListTodo, t('meetings.agenda'))}
      <NoteText
        onChange={setAgendaText}
        placeholder={t('meetings.agenda.placeholder')}
        rows={phase === 'upcoming' ? 6 : 3}
        value={agendaText}
      />
    </section>
  )
  const minutes = (
    <section className={cn(card, phase !== 'upcoming' && 'border-emerald-500/30')} key="minutes">
      {heading(FileText, t('meetings.minutes'))}
      <NoteText
        onChange={setMinutesText}
        placeholder={t('meetings.minutes.placeholder')}
        rows={phase === 'upcoming' ? 3 : 10}
        value={minutesText}
      />
    </section>
  )
  const doneCount = items.filter((i) => i.done).length

  const actions = (
    <section className={card} key="actions">
      {heading(
        ListChecks,
        t('meetings.actions'),
        items.length > 0 && (
          <span className="ms-auto text-sm font-medium text-muted-foreground tabular-nums">
            {digits(doneCount)}/{digits(items.length)}
          </span>
        ),
      )}
      {items.length > 0 && (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemax={items.length}
          aria-valuenow={doneCount}
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
            style={{ width: `${(doneCount / items.length) * 100}%` }}
          />
        </div>
      )}
      <ul className="flex flex-col gap-1.5">
        {items.map((item, index) => {
          const task = item.task ? taskById.get(item.task) : undefined
          const owner = person(item.assignee)
          return (
            <li
              className="group flex flex-wrap items-center gap-2 rounded-xl border bg-background/60 px-3 py-2"
              key={item.id ?? `new${index}`}
            >
              <Checkbox
                aria-label={item.text}
                checked={item.done}
                onCheckedChange={(v) =>
                  saveItems(items.map((it, i) => (i === index ? { ...it, done: v === true } : it)))
                }
              />
              <span
                className={cn(
                  'min-w-0 flex-1 text-sm',
                  item.done && 'text-muted-foreground line-through',
                )}
                dir="auto"
              >
                {item.text}
              </span>
              <DropdownMenu dir={dir}>
                <DropdownMenuTrigger
                  aria-label={t('meetings.actions.owner')}
                  className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-1.5 text-xs text-muted-foreground hover:bg-muted"
                  title={owner?.display ?? t('meetings.actions.owner')}
                >
                  {owner ? (
                    <Avatar
                      className="size-6"
                      id={owner.id}
                      name={owner.name}
                      src={owner.avatarUrl}
                    />
                  ) : (
                    <UserRound aria-hidden className="size-4" />
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-72 w-56">
                  <DropdownMenuLabel>{t('meetings.actions.owner')}</DropdownMenuLabel>
                  {people.map((p) => (
                    <DropdownMenuItem
                      key={p.id}
                      onSelect={() =>
                        saveItems(
                          items.map((it, i) =>
                            i === index
                              ? { ...it, assignee: p.id === it.assignee ? null : p.id }
                              : it,
                          ),
                        )
                      }
                    >
                      <Avatar className="size-6" id={p.id} name={p.name} src={p.avatarUrl} />
                      <span className="truncate">{p.display}</span>
                      {p.id === item.assignee && (
                        <Check aria-hidden className="ms-auto size-4 text-primary" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {item.task ? (
                <button
                  className="flex h-8 max-w-44 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium hover:bg-muted"
                  onClick={() => setOpenTask(item.task)}
                  type="button"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: STATUS_COLOR[asStatus(task?.status ?? 'todo')] }}
                  />
                  <span className="truncate">
                    {task ? t(STATUS_LABEL[asStatus(task.status)]) : t('meetings.actions.openTask')}
                  </span>
                  <SquareArrowOutUpRight aria-hidden className="size-3 shrink-0" />
                </button>
              ) : (
                meeting.project && (
                  <Button
                    className="h-8 rounded-full px-2.5 text-xs"
                    disabled={busy === `task${index}`}
                    onClick={() => void makeTask(index)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {busy === `task${index}` ? (
                      <Loader2 aria-hidden className="size-3.5 animate-spin" />
                    ) : (
                      <Plus aria-hidden className="size-3.5" />
                    )}
                    {t('meetings.actions.toTask')}
                  </Button>
                )
              )}
              <button
                aria-label={t('meetings.actions.remove')}
                className="grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
                onClick={() => saveItems(items.filter((_, i) => i !== index))}
                type="button"
              >
                <Trash2 aria-hidden className="size-3.5" />
              </button>
            </li>
          )
        })}
      </ul>
      {!items.length && (
        <p className="text-sm text-muted-foreground">{t('meetings.actions.empty')}</p>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          addItem()
        }}
      >
        <Input
          className="h-11 rounded-xl"
          dir={draft ? 'auto' : dir}
          maxLength={500}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('meetings.actions.placeholder')}
          value={draft}
        />
        <Button
          aria-label={t('common.add')}
          className="size-11 rounded-xl"
          disabled={!draft.trim()}
          size="icon"
          type="submit"
        >
          <Plus aria-hidden className="size-4" />
        </Button>
      </form>
      {!meeting.project && (
        <p className="text-xs leading-6 text-muted-foreground">{t('meetings.actions.noProject')}</p>
      )}
    </section>
  )

  const presentCount = attendees.filter((a) => a.present).length

  return (
    <div className="flex flex-col gap-5">
      <header className="tb-rise flex flex-col gap-3">
        {!overlay && (
          <Link
            className="flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-primary"
            href="/meetings"
          >
            <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
            {t('meetings.back')}
          </Link>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]" dir={dir}>
                {meeting.title}
              </h1>
              {now !== null && <PhaseBadge meeting={meeting} now={now} />}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CalendarClock aria-hidden className="size-4" />
                {now !== null && (
                  <>
                    {formatLongDay(new Date(meeting.start), locale)}،{' '}
                    <span className="tabular-nums">{range(meeting)}</span>
                  </>
                )}
              </span>
              {meeting.location &&
                (isUrl(meeting.location) ? (
                  <a
                    className="flex items-center gap-1.5 font-medium text-primary hover:underline"
                    href={meeting.location}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <ExternalLink aria-hidden className="size-4" />
                    {t('meetings.join')}
                  </a>
                ) : (
                  <span className="flex items-center gap-1.5" dir="auto">
                    <MapPin aria-hidden className="size-4" />
                    {meeting.location}
                  </span>
                ))}
              {project ? (
                <Link
                  className="flex items-center gap-1.5 hover:text-primary"
                  href={`/projects/${project.id}/calendar`}
                >
                  <FolderKanban aria-hidden className="size-4" />
                  {project.name}
                </Link>
              ) : (
                <span className="flex items-center gap-1.5">
                  <FolderKanban aria-hidden className="size-4" />
                  {workspaceName}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <ShareMeeting
              canShare={canDelete}
              meetingId={meeting.id}
              meetingTitle={meeting.title}
              token={shareToken}
            />
            <Button
              className="h-10 rounded-xl"
              onClick={() => setEditing(true)}
              type="button"
              variant="outline"
            >
              <Pencil aria-hidden className="size-4" />
              {t('meetings.edit')}
            </Button>
            <Button
              className="h-10 rounded-xl px-5"
              disabled={!dirty || busy !== null}
              onClick={() => void save().then((ok) => ok && toast.success(t('meetings.saved')))}
              type="button"
            >
              {busy === 'save' ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <Save aria-hidden className="size-4" />
              )}
              {t('common.save')}
            </Button>
          </div>
        </div>
        {meeting.series && <SeriesNav meetingId={meeting.id} seriesId={meeting.series} />}
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {/* Always: agenda first, then the tasks, minutes last. */}
        <div className="tb-stagger flex min-w-0 flex-col gap-4">
          {[agenda, actions, minutes]}
        </div>

        <aside className="tb-stagger flex flex-col gap-4 lg:sticky lg:top-4">
          <section className={card}>
            <h2 className="flex items-center justify-between gap-2 text-base font-semibold">
              {t('meetings.attendees')}
              <span className="text-sm font-medium text-muted-foreground tabular-nums">
                {phase === 'upcoming'
                  ? digits(attendees.length)
                  : `${digits(presentCount)}/${digits(attendees.length)}`}
              </span>
            </h2>
            <ul className="flex flex-col gap-1">
              {attendees.map(({ present, user }) => {
                const p = person(user)
                return (
                  <li className="flex items-center gap-2.5 rounded-xl px-1 py-1" key={user}>
                    <Avatar
                      className={cn(
                        'size-8 transition-opacity',
                        phase !== 'upcoming' && !present && 'opacity-50',
                      )}
                      id={user}
                      name={p?.name ?? null}
                      src={p?.avatarUrl ?? null}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto">
                      {p?.display ?? '—'}
                      {user === meId && (
                        <span className="ms-1 text-xs text-muted-foreground">
                          {t('card.new.me')}
                        </span>
                      )}
                    </span>
                    {phase !== 'upcoming' && (
                      <button
                        aria-pressed={present}
                        className={cn(
                          'h-7 cursor-pointer rounded-full px-2.5 text-xs font-semibold transition-colors',
                          present
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-muted text-muted-foreground hover:bg-muted/70',
                        )}
                        onClick={() => togglePresent(user)}
                        title={t('meetings.attendance')}
                        type="button"
                      >
                        {t(present ? 'meetings.present' : 'meetings.absent')}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>

          <section className={card}>
            <h2 className="text-base font-semibold">{t('meetings.guests')}</h2>
            {guests.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {guests.map((name, i) => (
                  <li
                    className="flex h-8 items-center gap-1 rounded-full bg-muted ps-3 pe-1 text-sm"
                    key={`${name}${i}`}
                  >
                    <span dir="auto">{name}</span>
                    <button
                      aria-label={t('meetings.guests.remove')}
                      className="grid size-6 cursor-pointer place-items-center rounded-full hover:bg-background"
                      onClick={() => setGuestList(guests.filter((_, j) => j !== i))}
                      type="button"
                    >
                      <X aria-hidden className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const name = guestDraft.trim()
                if (!name) return
                setGuestDraft('')
                setGuestList([...guests, name])
              }}
            >
              <Input
                className="h-10 rounded-xl"
                dir={guestDraft ? 'auto' : dir}
                maxLength={80}
                onChange={(e) => setGuestDraft(e.target.value)}
                placeholder={t('meetings.guests.placeholder')}
                value={guestDraft}
              />
            </form>
          </section>
        </aside>
      </div>

      {/* Unsaved changes: a bar that rises from the bottom with Save and Discard. */}
      {dirty && (
        <div className="tb-rise sticky bottom-4 z-10 mx-auto flex w-full max-w-xl flex-wrap items-center gap-3 rounded-2xl border bg-card/95 p-3 shadow-lg backdrop-blur">
          <span className="flex items-center gap-2 text-sm font-medium">
            <span className="size-2 rounded-full bg-amber-500" />
            {t('meetings.unsaved')}
          </span>
          <span className="grow" />
          <Button
            className="h-10 rounded-xl"
            disabled={busy !== null}
            onClick={reset}
            type="button"
            variant="ghost"
          >
            {t('meetings.discard')}
          </Button>
          <Button
            className="h-10 rounded-xl px-5"
            disabled={busy !== null}
            onClick={() => void save().then((ok) => ok && toast.success(t('meetings.saved')))}
            type="button"
          >
            {busy === 'save' ? (
              <Loader2 aria-hidden className="size-4 animate-spin" />
            ) : (
              <Save aria-hidden className="size-4" />
            )}
            {t('common.save')}
          </Button>
        </div>
      )}

      {editing && (
        <MeetingDialog
          canDelete={canDelete}
          meId={meId}
          meeting={{ ...meeting, attendees }}
          onClose={() => {
            setEditing(false)
            overlay?.reload()
          }}
          onDeleted={overlay?.close}
          people={people}
          projects={projects}
          workspaceId={meeting.workspace}
        />
      )}
      {openTask !== null && <CardLauncher onClose={() => setOpenTask(null)} taskId={openTask} />}
    </div>
  )
}
