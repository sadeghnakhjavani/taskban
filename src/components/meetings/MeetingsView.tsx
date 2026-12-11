'use client'

import { CalendarDays, CalendarPlus, FileText, FolderKanban, ListChecks, MapPin } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { formatTime } from '@/components/board/DuePicker'
import { prepareOccurrence } from '@/app/(app)/seriesActions'
import { AgendaList, CalChip, type CalItem, MonthView } from '@/components/calendar/CalendarViews'
import type { PlannedRow } from '@/lib/series'
import { EmptyState } from '@/components/shell/Page'
import { Avatar } from '@/components/shell/Avatar'
import type { Person } from '@/components/shell/PeoplePicker'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/i18n/messages'
import { meetingPhase, type MeetingRow } from '@/lib/meetingTypes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { MeetingDialog, type MeetingProject } from './MeetingDialog'

type View = 'calendar' | 'past' | 'upcoming'

/** "10:00 – 11:00" in the viewer's clock. */
export const useTimeRange = () => {
  const { locale } = useI18n()
  return (m: Pick<MeetingRow, 'end' | 'start'>) => {
    const at = (iso: string) => {
      const d = new Date(iso)
      return formatTime(d.getHours() * 60 + d.getMinutes(), locale)
    }
    return m.end ? `${at(m.start)} – ${at(m.end)}` : at(m.start)
  }
}

/** A meeting's state as a small badge; "in progress" pulses. */
export const PhaseBadge: React.FC<{ meeting: MeetingRow; now: number }> = ({ meeting, now }) => {
  const { t } = useI18n()
  const phase = meetingPhase(meeting, now)
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2 text-xs font-semibold',
        phase === 'live' && 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        phase === 'upcoming' && 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
        phase === 'done' && 'bg-muted text-muted-foreground',
      )}
    >
      {phase === 'live' && <span className="tb-online size-1.5 rounded-full bg-emerald-500" />}
      {t(`meetings.status.${phase}`)}
    </span>
  )
}

/**
 * The workspace's meetings: upcoming and past lists grouped by day, or a month calendar. Drawn in
 * the browser only, because "now" follows the viewer's clock.
 */
export const MeetingsView: React.FC<{
  meId: number
  meetings: MeetingRow[]
  people: Person[]
  /** Sessions of repeating meetings not created yet; opening one prepares it. */
  planned?: PlannedRow[]
  projects: MeetingProject[]
  workspaceId: number
}> = (props) => {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  const { locale, t } = useI18n()
  const [view, setView] = useState<View>('upcoming')
  const [creating, setCreating] = useState<null | { start?: string }>(null)
  const { meetings, people, projects } = props
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const projectName = (id: null | number) => projects.find((p) => p.id === id)?.name ?? null
  const range = useTimeRange()
  const router = useRouter()
  const prepare = async (p: PlannedRow) => {
    const result = await prepareOccurrence(p.seriesId, p.at)
    if (result.error || !result.id) return void toast.error(result.error ?? t('common.error'))
    router.push(`/meetings/${result.id}`)
  }

  if (!now) return <div aria-busy className="h-96 animate-pulse rounded-2xl border bg-card" />
  const ts = now.getTime()
  const toItem = (m: MeetingRow): CalItem => ({
    end: m.end,
    href: `/meetings/${m.id}`,
    key: `m${m.id}`,
    kind: 'meeting',
    start: m.start,
    sub: projectName(m.project),
    title: m.title,
  })
  const plannedItems: CalItem[] = (props.planned ?? []).map((p) => ({
    key: `p${p.seriesId}@${p.at}`,
    kind: 'meeting',
    onOpen: () => void prepare(p),
    planned: true,
    start: p.at,
    sub: projectName(p.project) ?? t('repeat.series.planned'),
    title: p.title,
  }))
  // Upcoming keeps meetings still running; past is everything already over.
  const upcoming = meetings.filter((m) => meetingPhase(m, ts) !== 'done')
  const past = meetings.filter((m) => meetingPhase(m, ts) === 'done')
  const byId = new Map(meetings.map((m) => [`m${m.id}`, m]))

  const row = (item: CalItem) => {
    if (item.planned) return <CalChip full item={item} />
    const m = byId.get(item.key)!
    const done = m.actionItems.filter((a) => a.done).length
    return (
      <Link data-shortcut="item"
        className="tb-lift group flex flex-col gap-2 rounded-xl border bg-background/60 p-3 hover:border-orange-500/40 sm:flex-row sm:items-center sm:gap-4"
        href={item.href!}
      >
        <span className="flex shrink-0 items-center gap-2 sm:w-32 sm:flex-col sm:items-start sm:gap-1">
          <span className="text-sm font-bold tabular-nums">{range(m)}</span>
          <PhaseBadge meeting={m} now={ts} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-semibold group-hover:text-primary" dir="auto">
            {m.title}
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {item.sub && (
              <span className="flex items-center gap-1">
                <FolderKanban aria-hidden className="size-3.5" />
                {item.sub}
              </span>
            )}
            {m.location && (
              <span className="flex min-w-0 items-center gap-1">
                <MapPin aria-hidden className="size-3.5 shrink-0" />
                <span className="max-w-56 truncate" dir="auto">
                  {m.location}
                </span>
              </span>
            )}
            {m.minutes.trim() && (
              <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <FileText aria-hidden className="size-3.5" />
                {t('meetings.hasMinutes')}
              </span>
            )}
            {m.actionItems.length > 0 && (
              <span className="flex items-center gap-1">
                <ListChecks aria-hidden className="size-3.5" />
                {formatNumber(done, locale)}/{formatNumber(m.actionItems.length, locale)}
              </span>
            )}
          </span>
        </span>
        <span className="flex items-center -space-x-1.5 rtl:space-x-reverse">
          {m.attendees.slice(0, 5).map(({ user }) => {
            const p = peopleById.get(user)
            return (
              <Avatar
                className="size-7 ring-2 ring-card"
                id={user}
                key={user}
                name={p?.name ?? p?.display ?? null}
                src={p?.avatarUrl ?? null}
              />
            )
          })}
          {m.attendees.length > 5 && (
            <span className="grid size-7 place-items-center rounded-full bg-muted text-[0.65rem] font-bold ring-2 ring-card">
              +{formatNumber(m.attendees.length - 5, locale)}
            </span>
          )}
        </span>
      </Link>
    )
  }

  const empty = (text: string) => (
    <EmptyState icon={CalendarDays} text={t('meetings.empty.body')} title={text} />
  )

  return (
    <section className="tb-rise flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-10 items-center gap-0.5 rounded-full border bg-card p-0.5" role="group">
          {(['upcoming', 'past', 'calendar'] as const).map((value) => (
            <button data-shortcut="view"
              aria-pressed={view === value}
              className={cn(
                'h-full cursor-pointer rounded-full px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors',
                view === value && 'bg-primary/10 text-primary',
              )}
              key={value}
              onClick={() => setView(value)}
              type="button"
            >
              {t(`meetings.view.${value}`)}
              {value !== 'calendar' && (
                <span className="ms-1.5 text-xs opacity-70">
                  {formatNumber((value === 'upcoming' ? upcoming : past).length, locale)}
                </span>
              )}
            </button>
          ))}
        </div>
        <span className="grow" />
        <Button data-shortcut="new" className="h-10 rounded-xl" onClick={() => setCreating({})} type="button">
          <CalendarPlus aria-hidden className="size-4" />
          {t('meetings.new')}
        </Button>
      </div>

      <div className="tb-page" key={view}>
        {view === 'calendar' ? (
          <MonthView
            items={[...meetings.map(toItem), ...plannedItems]}
            now={now}
            onDay={(day) => {
              const start = new Date(day)
              start.setHours(10, 0, 0, 0)
              setCreating({ start: start.toISOString() })
            }}
          />
        ) : (
          <AgendaList
            direction={view}
            empty={empty(t(view === 'upcoming' ? 'meetings.empty.upcoming' : 'meetings.empty.past'))}
            items={view === 'upcoming' ? [...upcoming.map(toItem), ...plannedItems] : past.map(toItem)}
            now={now}
            render={row}
          />
        )}
      </div>

      {creating && (
        <MeetingDialog
          initialStart={creating.start}
          meId={props.meId}
          onClose={() => setCreating(null)}
          people={people}
          projects={projects}
          workspaceId={props.workspaceId}
        />
      )}
    </section>
  )
}
