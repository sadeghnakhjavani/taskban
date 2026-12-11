'use client'

import { CalendarDays, Check, Loader2, LogOut, RefreshCw } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { prepareOccurrence } from '@/app/(app)/seriesActions'
import { CardLauncher } from '@/components/board/CardLauncher'
import { startOfDay } from '@/components/board/DuePicker'
import { MeetingDialog, type MeetingWorkspace } from '@/components/meetings/MeetingDialog'
import { GoogleIcon } from '@/components/shell/GoogleIcon'
import { EmptyState } from '@/components/shell/Page'
import { shiftDays } from '@/lib/calendar'
import type { MeetingRow } from '@/lib/meetingTypes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { AgendaList, type CalItem, type CalKind, KIND_STYLE, MonthView } from './CalendarViews'
import { ReminderDialog, type ReminderItem, type ReminderTarget } from './ReminderDialog'
import { SidePanel } from './SidePanel'
import { useGoogleCalendar } from './useGoogleCalendar'

/** Items as the server sends them: a task carries its id, a meeting or reminder itself, opened in place. */
export type MyCalendarItem = Omit<CalItem, 'onOpen'> & {
  meeting?: MeetingRow
  /** A repeating meeting's session not created yet: opening it prepares it. */
  plannedMeeting?: { at: string; seriesId: number }
  reminder?: ReminderItem
  taskId?: number
  /** Which calendar it is on: `p<projectId>`, or `w<workspaceId>` for a meeting without a project. */
  calendar: string
}
/** What a reminder's dialog needs from its project. */
export type ReminderProject = ReminderTarget & { archived: boolean; isAdmin: boolean }
/** One calendar of the list: a project (or a workspace's meetings without one). */
export type MyCalendarSource = { color: null | string; key: string; name: string }

const KINDS: CalKind[] = ['task', 'meeting', 'reminder']
/** How far ahead the "upcoming" list looks. */
const AHEAD_DAYS = 30

/** A row of the calendars list: a coloured box that is filled while shown. */
const CalendarToggle: React.FC<{
  box?: string
  color?: null | string
  label: string
  on: boolean
  onToggle: () => void
}> = ({ box, color, label, on, onToggle }) => (
  <button
    aria-pressed={on}
    className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-start text-sm transition-colors hover:bg-muted"
    onClick={onToggle}
    type="button"
  >
    <span
      className={cn(
        'grid size-[1.125rem] shrink-0 place-items-center rounded-[5px] border-2 transition-colors',
        on ? box : 'border-muted-foreground/50 bg-transparent',
      )}
      style={color ? { backgroundColor: on ? color : undefined, borderColor: color } : undefined}
    >
      {on && <Check aria-hidden className="size-3 text-white" strokeWidth={3.5} />}
    </span>
    <span className="truncate">{label}</span>
  </button>
)

/**
 * Everything of the user's on one calendar: a month or the next 30 days. A side list (like Google
 * Calendar's) shows or hides each calendar (project), and connects the user's Google calendars,
 * read in the browser (see `useGoogleCalendar`).
 */
export const MyCalendar: React.FC<{
  items: MyCalendarItem[]
  meId: number
  reminderProjects: Record<number, ReminderProject>
  calendars: MyCalendarSource[]
  /** The user's workspaces, for a meeting's dialog. */
  workspaces: (MeetingWorkspace & { owner: boolean })[]
}> = ({ calendars, items, meId, reminderProjects, workspaces }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  const [view, setView] = useState<'month' | 'upcoming'>('month')
  const [hidden, setHidden] = useState<CalKind[]>([])
  const [hiddenCals, setHiddenCals] = useState<string[]>([])
  const [openTask, setOpenTask] = useState<null | number>(null)
  const [openReminder, setOpenReminder] = useState<null | ReminderItem>(null)
  const [openMeeting, setOpenMeeting] = useState<null | number>(null)
  const google = useGoogleCalendar(t('mycal.google.untitled'))
  // Google calendars start as shown or hidden like in Google; a press here overrides that.
  const [googleOn, setGoogleOn] = useState<Record<string, boolean>>({})
  const googleShown = (cal: { id: string; selected: boolean }) => googleOn[cal.id] ?? cal.selected

  useEffect(() => {
    if (google.error)
      toast.error(
        t(google.error === 'auth' ? 'mycal.google.error.auth' : 'mycal.google.error.load'),
      )
  }, [google.error, t])

  const shown: CalItem[] = useMemo(() => {
    const ours: CalItem[] = items
      .filter((item) => !hidden.includes(item.kind) && !hiddenCals.includes(item.calendar))
      .map(({ calendar: _cal, meeting, plannedMeeting, reminder, taskId, ...item }) =>
        taskId
          ? { ...item, onOpen: () => setOpenTask(taskId) }
          : meeting
            ? { ...item, onOpen: () => setOpenMeeting(meeting.id) }
            : reminder
              ? { ...item, onOpen: () => setOpenReminder(reminder) }
              : plannedMeeting
                ? {
                    ...item,
                    onOpen: () =>
                      void prepareOccurrence(plannedMeeting.seriesId, plannedMeeting.at).then((result) =>
                        result.id ? router.push(`/meetings/${result.id}`) : toast.error(result.error ?? t('common.error')),
                      ),
                  }
                : item,
      )
    if (hidden.includes('google')) return ours
    const visible = new Set(
      google.calendars.filter((cal) => googleOn[cal.id] ?? cal.selected).map((cal) => cal.id),
    )
    const theirs = google.items
      .filter((item) => visible.has(item.calendarId))
      .map(({ calendarId: _id, ...item }) => item)
    return [...ours, ...theirs]
  }, [items, hidden, hiddenCals, google.calendars, google.items, googleOn])

  if (!now) return <div aria-busy className="h-[32rem] animate-pulse rounded-2xl border bg-card" />
  const today = startOfDay(now)
  const until = shiftDays(today, AHEAD_DAYS).toISOString()
  const ahead = shown.filter(
    (item) =>
      item.start < until &&
      (item.start >= today.toISOString() || (item.kind === 'task' && !item.done)),
  )
  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
  const reminderProject = openReminder ? reminderProjects[openReminder.project ?? 0] : undefined

  // Read from the items, so a saved meeting shows its fresh copy.
  const meeting = items.find((i) => i.meeting && i.meeting.id === openMeeting)?.meeting
  const meetingWorkspace = workspaces.find((w) => w.id === meeting?.workspace)
  const targets = Object.values(reminderProjects).filter(
    (p) => !p.archived || p.id === openReminder?.project,
  )

  const viewSwitch = (
    <div className="flex h-10 items-center gap-0.5 rounded-full border bg-card p-0.5" role="group">
      {(['month', 'upcoming'] as const).map((value) => (
        <button
          aria-pressed={view === value}
          className={cn(
            'h-full cursor-pointer rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors',
            view === value && 'bg-primary/10 text-primary',
          )}
          data-shortcut="view"
          key={value}
          onClick={() => setView(value)}
          type="button"
        >
          {t(`calendar.view.${value}`)}
        </button>
      ))}
    </div>
  )
  // The kinds, where the project calendar has its filters.
  const kindChips = (
    <div className="flex flex-wrap items-center gap-1.5">
      {(google.status === 'on' ? [...KINDS, 'google' as const] : KINDS).map((kind) => {
        const Icon = KIND_STYLE[kind].icon
        const on = !hidden.includes(kind)
        return (
          <button
            aria-pressed={on}
            className={cn(
              'flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-medium transition-colors',
              on ? KIND_STYLE[kind].chip : 'bg-card text-muted-foreground line-through opacity-70',
            )}
            key={kind}
            onClick={() => setHidden((all) => toggle(all, kind))}
            type="button"
          >
            <Icon aria-hidden className="size-4" />
            {t(`mycal.kind.${kind}`)}
          </button>
        )
      })}
    </div>
  )
  // The calendars list, at the end side (left in Persian), like Google Calendar's.
  const panel = (
    <SidePanel at="lg" className="lg:sticky lg:top-4" id="calendars" title={t('mycal.calendars')}>
      <div>
        <h2 className="px-2 pb-1 text-xs font-bold text-muted-foreground">{t('mycal.mine')}</h2>
        <div className="flex max-h-[22rem] flex-col overflow-y-auto">
          {calendars.map((cal) => (
            <CalendarToggle
              box="bg-primary border-primary"
              color={cal.color}
              key={cal.key}
              label={cal.name}
              on={!hiddenCals.includes(cal.key)}
              onToggle={() => setHiddenCals((all) => toggle(all, cal.key))}
            />
          ))}
        </div>
      </div>
      {google.status !== 'unavailable' && (
        <div>
          <h2 className="flex items-center gap-1.5 px-2 pb-1 text-xs font-bold text-muted-foreground">
            <GoogleIcon className="size-3.5" />
            {t('mycal.kind.google')}
          </h2>
          {google.status === 'on' ? (
            <div className="flex flex-col">
              <div className="flex max-h-[16rem] flex-col overflow-y-auto">
                {google.calendars.map((cal) => (
                  <CalendarToggle
                    color={cal.color}
                    key={cal.id}
                    label={cal.name}
                    on={googleShown(cal)}
                    onToggle={() => setGoogleOn((all) => ({ ...all, [cal.id]: !googleShown(cal) }))}
                  />
                ))}
                {!google.calendars.length && (
                  <Loader2
                    aria-hidden
                    className="mx-2 my-2 size-4 animate-spin text-muted-foreground"
                  />
                )}
              </div>
              <button
                className="mt-1 flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={google.disconnect}
                type="button"
              >
                <LogOut aria-hidden className="size-3.5" />
                {t('mycal.google.disconnect')}
              </button>
            </div>
          ) : (
            <>
              <button
                className="mt-1 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed px-2.5 text-sm font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:cursor-wait disabled:opacity-70"
                disabled={google.status === 'connecting'}
                onClick={google.connect}
                type="button"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-background shadow-xs ring-1 ring-border">
                  {google.status === 'connecting' ? (
                    <Loader2 aria-hidden className="size-4 animate-spin" />
                  ) : google.status === 'expired' ? (
                    <RefreshCw aria-hidden className="size-4" />
                  ) : (
                    <GoogleIcon className="size-4" />
                  )}
                </span>
                {t(google.status === 'expired' ? 'mycal.google.reconnect' : 'mycal.google.connect')}
              </button>
              {google.status === 'expired' && (
                <p className="px-2 pt-1.5 text-xs text-muted-foreground">
                  {t('mycal.google.expired')}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </SidePanel>
  )

  return (
    <section className="tb-rise flex flex-col gap-4">
      <div className="tb-page" key={view}>
        {view === 'month' ? (
          <MonthView
            controls={viewSwitch}
            items={shown}
            now={now}
            side={panel}
            toolbar={kindChips}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {viewSwitch}
              <span className="grow" />
              {kindChips}
            </div>
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <AgendaList
                  direction="upcoming"
                  empty={<EmptyState icon={CalendarDays} text={t('mycal.empty')} />}
                  items={ahead}
                  now={now}
                />
              </div>
              {panel}
            </div>
          </div>
        )}
      </div>

      {openTask !== null && <CardLauncher onClose={() => setOpenTask(null)} taskId={openTask} />}
      {openReminder && reminderProject && (
        <ReminderDialog
          canDelete={reminderProject.isAdmin || openReminder.createdBy === meId}
          canEdit
          initialStart={openReminder.start}
          key={openReminder.id}
          meId={meId}
          members={reminderProject.members}
          onClose={() => setOpenReminder(null)}
          projectId={openReminder.project!}
          projects={targets}
          reminder={openReminder}
        />
      )}
      {meeting && (
        <MeetingDialog
          canDelete={meeting.createdBy === meId || Boolean(meetingWorkspace?.owner)}
          key={meeting.id}
          meId={meId}
          meeting={meeting}
          onClose={() => setOpenMeeting(null)}
          onDeleted={() => setOpenMeeting(null)}
          people={meetingWorkspace?.people ?? []}
          projects={meetingWorkspace?.projects ?? []}
          workspaceId={meeting.workspace}
          workspaces={workspaces}
        />
      )}
    </section>
  )
}
