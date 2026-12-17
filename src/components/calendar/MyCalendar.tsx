'use client'

import {
  CalendarDays,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  PanelLeft,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { saveCalendarPrefs } from '@/app/(app)/personalTrashActions'
import { prepareOccurrence } from '@/app/(app)/seriesActions'
import { useBoolPref } from '@/components/board/boardPrefs'
import type { BoardLabel } from '@/components/board/CardDialog'
import { NewTaskDialog } from '@/components/board/NewTaskDialog'
import { CardLauncher } from '@/components/board/CardLauncher'
import { startOfDay, ymd } from '@/components/board/DuePicker'
import { MeetingDialog, type MeetingWorkspace } from '@/components/meetings/MeetingDialog'
import { GoogleIcon } from '@/components/shell/GoogleIcon'
import { EmptyState } from '@/components/shell/Page'
import { dueOn } from '@/lib/calendar'
import type { MeetingRow } from '@/lib/meetingTypes'
import type { CalendarPrefs } from '@/lib/personalTrash'
import { openMeeting as showMeeting } from '@/components/shell/openMeeting'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { type CalMode, type CalRange, RangeSwitch, RangeView } from './CalendarRange'
import { type CalItem, type CalKind, KIND_STYLE, type MonthCtx, MonthView } from './CalendarViews'
import { dateOf } from './DateJump'
import { MiniMonth } from './MiniMonth'
import type { Person } from '@/components/shell/PeoplePicker'
import { ReminderDialog, type ReminderItem } from './ReminderDialog'
import { CalendarPicker } from './CalendarPicker'
import { CalendarCreate, type CreateKind } from './CalendarCreate'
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
export type ReminderProject = {
  avatarUrl: null | string
  color: null | string
  id: number
  members: Person[]
  name: string
  archived: boolean
  isAdmin: boolean
  labels: BoardLabel[]
  workspace: number
}
/** One calendar of the list: a project (or a workspace's meetings without one). */
export type MyCalendarSource = { color: null | string; key: string; name: string }

const KINDS: CalKind[] = ['task', 'meeting', 'reminder']
const RANGE_PREF = 'taskban:mycal:range'
const isRange = (v: null | string): v is CalRange =>
  v === 'day' || v === 'week' || v === 'month' || v === 'year'
/**
 * URL filters: `?view=d|w|m|y|l` (l: the list) and `?type=task,session,reminder,google` (only
 * those kinds). They apply without replacing the saved view, and stay until the user changes it.
 */
const VIEW_PARAM: Record<string, CalRange | 'list'> = {
  d: 'day',
  l: 'list',
  m: 'month',
  w: 'week',
  y: 'year',
}
const TYPE_PARAM: Record<string, CalKind> = {
  google: 'google',
  meeting: 'meeting',
  reminder: 'reminder',
  session: 'meeting',
  task: 'task',
}
/** A `null` state lets the router see the new URL too. */
const dropParam = (name: string) => {
  const url = new URL(window.location.href)
  if (!url.searchParams.has(name)) return
  url.searchParams.delete(name)
  window.history.replaceState(null, '', url)
}
/** Tasks mode keeps undone tasks from before the shown day. */
const everything = () => true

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
  /** Which calendars the account remembers as shown or hidden. */
  initialPrefs: CalendarPrefs
  /** The user's workspaces, for a meeting's dialog. */
  workspaces: (MeetingWorkspace & { owner: boolean })[]
  /** The active workspace: a new meeting goes there, as on the meetings page. */
  workspaceId: number
}> = ({ calendars, initialPrefs, items, meId, reminderProjects, workspaceId, workspaces }) => {
  const { locale, t } = useI18n()
  const router = useRouter()
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  // Day … Schedule, remembered on this device; by default the week, and the day on phones.
  const [range, setRangeState] = useState<CalRange>('week')
  useEffect(() => {
    const saved = localStorage.getItem(RANGE_PREF)
    if (isRange(saved)) setRangeState(saved)
    // Phones open on the day until the user picks another view.
    else if (window.matchMedia('(max-width: 767px)').matches) setRangeState('day')
  }, [])
  const setRange = React.useCallback((next: CalRange) => {
    dropParam('view')
    setRangeState(next)
    localStorage.setItem(RANGE_PREF, next)
  }, [])
  const [mode, setMode] = useState<CalMode>('calendar')
  const pickMode = React.useCallback((next: CalMode) => {
    dropParam('view')
    setMode(next)
  }, [])
  const [anchor, setAnchor] = useState<Date | null>(null)
  // Counts presses of "current": the schedule scrolls back to its now line on each.
  const [nowJump, setNowJump] = useState(0)
  const [showDone, setShowDone] = useBoolPref('taskban:mycal:show-done', true)
  const [hidden, setHidden] = useState<CalKind[]>([])
  const [hiddenCals, setHiddenCals] = useState<string[]>(initialPrefs.hiddenCals)
  const [openTask, setOpenTask] = useState<null | number>(null)
  const [openReminder, setOpenReminder] = useState<null | ReminderItem>(null)
  const [openMeeting, setOpenMeeting] = useState<null | number>(null)
  const [collapsed, setCollapsed] = useBoolPref('taskban:calendar-panel:calendars', false)
  // Phones: the calendars panel is folded away until the toolbar button opens it.
  const [mobilePanel, setMobilePanel] = useState(false)
  const [creating, setCreating] = useState<Date | null>(null)
  const searchParams = useSearchParams()
  // After the saved view above, so the URL wins.
  const askedView = searchParams.get('view')
  useEffect(() => {
    const view = VIEW_PARAM[askedView ?? '']
    if (!view) return
    setAnchor(null)
    setMode(view === 'list' ? 'tasks' : 'calendar')
    if (view !== 'list') setRangeState(view)
  }, [askedView])
  const askedType = searchParams.get('type')
  useEffect(() => {
    const wantedKinds = (askedType ?? '').split(',').flatMap((v) => TYPE_PARAM[v] ?? [])
    if (!wantedKinds.length) return
    setHidden([...KINDS, 'google' as const].filter((kind) => !wantedKinds.includes(kind)))
  }, [askedType])
  // `?new=task|meeting|reminder`: straight to that form.
  const wanted = searchParams.get('new')
  useEffect(() => {
    if (wanted !== 'task' && wanted !== 'meeting' && wanted !== 'reminder') return
    // Drop `?new=` first and at once (not through the router, whose replace lands later and
    // would overwrite the history entry of the dialog opened below).
    window.history.replaceState(window.history.state, '', '/calendar')
    setAdding({ day: new Date(), what: wanted })
  }, [wanted]) // eslint-disable-line react-hooks/exhaustive-deps
  const [adding, setAdding] = useState<null | { day: Date; what: CreateKind }>(null)
  const google = useGoogleCalendar(t('mycal.google.untitled'))
  // Google calendars start as shown or hidden like in Google; a press here overrides that.
  const [googleOn, setGoogleOn] = useState<Record<string, boolean>>(initialPrefs.googleOn)
  // Every change is saved on the account (after a short pause), so the next visit starts the same.
  const savedPrefs = React.useRef(JSON.stringify(initialPrefs))
  useEffect(() => {
    const prefs = { googleOn, hiddenCals }
    const json = JSON.stringify(prefs)
    if (json === savedPrefs.current) return
    const id = setTimeout(() => {
      savedPrefs.current = json
      void saveCalendarPrefs(prefs)
    }, 600)
    return () => clearTimeout(id)
  }, [googleOn, hiddenCals])
  const googleShown = (cal: { id: string; selected: boolean }) => googleOn[cal.id] ?? cal.selected

  useEffect(() => {
    if (google.error)
      toast.error(
        t(google.error === 'auth' ? 'mycal.google.error.auth' : 'mycal.google.error.load'),
      )
  }, [google.error, t])

  // A dragged or resized card shows its new time at once, until the server's copy arrives.
  const [moved, setMoved] = useState<Record<string, { end: null | string; start: string }>>({})
  useEffect(() => setMoved({}), [items])
  const send = (url: string, body: unknown, method = 'PATCH') =>
    fetch(url, {
      body: JSON.stringify(body),
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      method,
    }).then(async (res) => {
      if (res.ok) return
      const answer = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
      throw new Error(answer.errors?.[0]?.message || t('common.error'))
    })
  const reschedule =
    (key: string, run: (to: { end: null | string; start: string }) => Promise<void>) =>
    (to: { end: null | string; start: string }) => {
      setMoved((m) => ({ ...m, [key]: to }))
      run(to)
        .then(() => router.refresh())
        .catch((err) => {
          setMoved((m) => {
            const rest = { ...m }
            delete rest[key]
            return rest
          })
          toast.error(err instanceof Error ? err.message : t('common.error'))
        })
    }

  const shown: CalItem[] = useMemo(() => {
    const ours: CalItem[] = items
      .filter(
        (item) =>
          !hidden.includes(item.kind) &&
          !hiddenCals.includes(item.calendar) &&
          (showDone || !(item.kind === 'task' && item.done)),
      )
      .map(({ calendar: _cal, meeting, plannedMeeting, reminder, taskId, ...raw }) => {
        const to = moved[raw.key]
        const item = to ? { ...raw, end: to.end ?? raw.end, start: to.start } : raw
        return taskId
          ? {
              ...item,
              onMove: reschedule(item.key, (at) =>
                send(`/api/tasks/${taskId}`, { dueDate: at.start }),
              ),
              onOpen: () => setOpenTask(taskId),
            }
          : meeting
            ? {
                ...item,
                onMove: reschedule(item.key, (at) =>
                  send(`/api/meetings/${meeting.id}`, {
                    end: at.end ?? meeting.end,
                    start: at.start,
                  }),
                ),
                onOpen: () => setOpenMeeting(meeting.id),
              }
            : reminder
              ? {
                  ...item,
                  onMove: reminder.recurrence
                    ? undefined
                    : reschedule(item.key, (at) =>
                        send(`/api/project-reminders/${reminder.id}`, {
                          ...(at.end ? { end: at.end } : {}),
                          start: at.start,
                        }),
                      ),
                  onOpen: () => setOpenReminder(reminder),
                }
              : plannedMeeting
                ? {
                    ...item,
                    onOpen: () =>
                      void prepareOccurrence(plannedMeeting.seriesId, plannedMeeting.at).then(
                        (result) =>
                          result.id
                            ? showMeeting(result.id)
                            : toast.error(result.error ?? t('common.error')),
                      ),
                  }
                : item
      })
    if (hidden.includes('google')) return ours
    const visible = new Set(
      google.calendars.filter((cal) => googleOn[cal.id] ?? cal.selected).map((cal) => cal.id),
    )
    const theirs = google.items
      .filter((item) => visible.has(item.calendarId))
      .map(({ calendarId: _id, ...item }) => item)
    return [...ours, ...theirs]
  }, [items, moved, hidden, hiddenCals, showDone, google.calendars, google.items, googleOn])

  const hourly = mode === 'calendar' && range === 'day'
  const section = useRef<HTMLElement>(null)
  // The hour grids open scrolled to now; the other views, and the filters, start at the top.
  useEffect(() => {
    if (hourly && !mobilePanel) return
    section.current?.scrollTo({ top: 0 })
    if (!hourly) window.scrollTo({ top: 0 })
  }, [hourly, mobilePanel, mode, range])

  if (!now) return <div aria-busy className="h-[32rem] animate-pulse rounded-2xl border bg-card" />
  const today = startOfDay(now)
  const day = anchor ?? today
  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  // Read from the items, so a saved meeting shows its fresh copy.
  const meeting = items.find((i) => i.meeting && i.meeting.id === openMeeting)?.meeting
  const meetingWorkspace = workspaces.find((w) => w.id === meeting?.workspace)
  const targets = Object.values(reminderProjects).filter((p) => !p.archived)

  const addingWorkspace = workspaces.find((w) => w.id === workspaceId)

  const controls = (
    <RangeSwitch
      mode={mode}
      onMode={pickMode}
      onRange={setRange}
      onToday={() => {
        setAnchor(today)
        setNowJump((n) => n + 1)
      }}
      range={range}
    />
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
              'flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-medium transition-colors',
              on ? KIND_STYLE[kind].chip : 'bg-card text-muted-foreground line-through opacity-70',
            )}
            key={kind}
            onClick={() => {
              dropParam('type')
              setHidden((all) => toggle(all, kind))
            }}
            type="button"
          >
            <Icon aria-hidden className="size-4" />
            {t(`mycal.kind.${kind}`)}
          </button>
        )
      })}
    </div>
  )
  const leadClass =
    'grid size-9 cursor-pointer place-items-center rounded-xl border bg-card hover:bg-muted'
  const lead = (
    <>
      <button
        aria-expanded={!collapsed}
        aria-label={t(collapsed ? 'calendar.panel.show' : 'calendar.panel.hide')}
        className={cn(leadClass, 'max-lg:hidden')}
        data-shortcut="panel"
        onClick={() => setCollapsed(!collapsed)}
        title={t('mycal.calendars')}
        type="button"
      >
        <PanelLeft aria-hidden className="size-4 rtl:-scale-x-100" />
      </button>
      <button
        aria-expanded={mobilePanel}
        aria-label={t('mycal.calendars')}
        className={cn(
          leadClass,
          'lg:hidden max-sm:order-last',
          mobilePanel && 'bg-primary/10 text-primary',
        )}
        onClick={() => setMobilePanel((v) => !v)}
        type="button"
      >
        <SlidersHorizontal aria-hidden className="size-4" />
      </button>
    </>
  )
  // Google-like sidebar: Create, a small month, then the calendars. It collapses away.
  const panel = (ctx?: MonthCtx) =>
    collapsed && !mobilePanel ? null : (
      <aside
        className={cn(
          'flex w-full shrink-0 flex-col gap-4 max-lg:gap-3 max-lg:rounded-2xl max-lg:border max-lg:bg-card max-lg:p-3 lg:min-h-0 lg:w-64 lg:overflow-y-auto',
          collapsed && 'lg:hidden',
          !mobilePanel && 'max-lg:hidden',
        )}
      >
        <button
          className="flex h-14 w-fit cursor-pointer items-center gap-3 rounded-2xl bg-primary/10 max-lg:hidden ps-4 pe-6 text-sm font-semibold text-primary shadow-sm transition-shadow hover:shadow-md"
          data-shortcut="new"
          onClick={() => setCreating(today)}
          type="button"
        >
          <Plus aria-hidden className="size-6" />
          {t('mycal.create')}
        </button>
        {/* Desktop: a small month that jumps the big view to a day. */}
        {ctx && (
          <div className="max-lg:hidden">
            <MiniMonth ctx={ctx} />
          </div>
        )}
        <button
          aria-pressed={showDone}
          className={cn(
            'flex h-9 w-fit cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-medium transition-colors',
            showDone ? 'bg-primary/10 text-primary' : 'bg-card text-muted-foreground',
          )}
          onClick={() => setShowDone(!showDone)}
          type="button"
        >
          {showDone ? (
            <Eye aria-hidden className="size-4" />
          ) : (
            <EyeOff aria-hidden className="size-4" />
          )}
          {t('calendar.showDone')}
        </button>
        {/* Phones: the kind filters live here instead of crowding the toolbar. */}
        <div className="lg:hidden">{kindChips}</div>
        <CalendarPicker
          isOn={(key) => !hiddenCals.includes(key)}
          onSet={(keys, on) =>
            setHiddenCals((all) =>
              on ? all.filter((k) => !keys.includes(k)) : [...new Set([...all, ...keys])],
            )
          }
          options={calendars.map((cal) => ({ color: cal.color, key: cal.key, name: cal.name }))}
          title={t('mycal.mine')}
        />
        {google.status !== 'unavailable' && (
          <div>
            {google.status === 'on' ? (
              <div className="flex flex-col gap-1">
                {google.calendars.length ? (
                  <CalendarPicker
                    icon={<GoogleIcon className="size-3.5" />}
                    isOn={(key) =>
                      googleShown({
                        id: key,
                        selected: !!google.calendars.find((c) => c.id === key)?.selected,
                      })
                    }
                    onSet={(keys, on) =>
                      setGoogleOn((all) => ({
                        ...all,
                        ...Object.fromEntries(keys.map((k) => [k, on])),
                      }))
                    }
                    options={google.calendars.map((cal) => ({
                      color: cal.color,
                      key: cal.id,
                      name: cal.name,
                    }))}
                    title={t('mycal.googleCalendars')}
                  />
                ) : (
                  <Loader2
                    aria-hidden
                    className="mx-2 my-2 size-4 animate-spin text-muted-foreground"
                  />
                )}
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
                <h2 className="flex items-center gap-1.5 px-1 pb-1 text-xs font-semibold text-muted-foreground">
                  <GoogleIcon className="size-3.5" />
                  {t('mycal.googleCalendars')}
                </h2>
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
                  {t(
                    google.status === 'expired' ? 'mycal.google.reconnect' : 'mycal.google.connect',
                  )}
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
      </aside>
    )

  return (
    <section
      className={cn(
        // Desktop: the calendar fills the screen; its box stays put and scrolls inside.
        'tb-rise flex flex-col gap-4 lg:-mt-6 lg:-mb-32 lg:h-dvh lg:pt-6 lg:pb-24',
        // Day and week cover the screen and scroll inside: over the shell's gutters and down behind
        // the tab bar. The other views are plain page content: the page scrolls, the header pins.
        hourly &&
          'max-lg:-mx-4 max-lg:-mt-6 max-lg:-mb-32 max-lg:h-dvh max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:px-4 sm:max-lg:-mx-6 sm:max-lg:px-6',
      )}
      ref={section}
    >
      <div
        className={cn(
          'tb-page flex flex-1 flex-col lg:min-h-0',
          mode === 'calendar' && range === 'year' && 'min-h-0',
        )}
        key={`${mode}-${range}`}
      >
        {mode === 'calendar' && (range === 'month' || range === 'week') ? (
          <MonthView
            controls={controls}
            flat
            hideToday
            items={shown}
            lead={lead}
            month={ymd(day, locale)}
            now={now}
            onDay={setCreating}
            onMonth={(m) => setAnchor(dateOf(m.y, m.m, m.d, locale))}
            side={panel}
            toolbar={<div className="max-lg:hidden">{kindChips}</div>}
            week={range === 'week'}
          />
        ) : (
          <RangeView
            anchor={day}
            controls={controls}
            empty={<EmptyState icon={CalendarDays} text={t('mycal.schedule.empty')} />}
            hideToday
            items={shown}
            jump={nowJump}
            keep={mode === 'tasks' ? everything : undefined}
            lead={lead}
            now={now}
            onAnchor={setAnchor}
            onOpenDay={(d) => {
              setAnchor(d)
              setRange('day')
            }}
            onSlot={(at) => setCreating(at)}
            range={mode === 'tasks' ? 'schedule' : (range as Exclude<CalRange, 'month' | 'week'>)}
            side={panel({
              month: ymd(day, locale),
              selected: day,
              setMonth: (m) => setAnchor(dateOf(m.y, m.m, m.d, locale)),
              setSelected: setAnchor,
              today,
            })}
            toolbar={<div className="max-lg:hidden">{kindChips}</div>}
          />
        )}
      </div>

      {creating && (
        <CalendarCreate
          canTask={targets.length > 0}
          day={creating}
          onClose={() => setCreating(null)}
          onPick={(what) => {
            setAdding({ day: creating, what })
            setCreating(null)
          }}
        />
      )}
      {adding?.what === 'task' && (
        <NewTaskDialog
          initialDue={dueOn(adding.day, null)}
          meId={meId}
          onClose={() => setAdding(null)}
          projects={targets}
        />
      )}
      {adding?.what === 'reminder' && (
        <ReminderDialog
          canDelete={false}
          canEdit
          // Noon keeps an all-day reminder on its day in any nearby time zone.
          initialStart={new Date(new Date(adding.day).setHours(12, 0, 0, 0)).toISOString()}
          onClose={() => setAdding(null)}
        />
      )}
      {adding?.what === 'meeting' && (
        <MeetingDialog
          initialStart={new Date(new Date(adding.day).setHours(10, 0, 0, 0)).toISOString()}
          meId={meId}
          onClose={() => setAdding(null)}
          people={addingWorkspace?.people ?? []}
          projects={addingWorkspace?.projects ?? []}
          workspaceId={workspaceId}
        />
      )}
      {openTask !== null && <CardLauncher onClose={() => setOpenTask(null)} taskId={openTask} />}
      {openReminder && (
        <ReminderDialog
          canDelete={!openReminder.holiday}
          canEdit={!openReminder.holiday}
          initialStart={openReminder.start}
          key={openReminder.id}
          onClose={() => setOpenReminder(null)}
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
