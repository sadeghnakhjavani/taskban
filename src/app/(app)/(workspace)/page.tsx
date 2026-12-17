import configPromise from '@payload-config'
import { ArrowLeft, FolderKanban } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { asPriority, PRIORITY_CHIP } from '@/components/board/priority'
import { loadMeetings } from '@/lib/meetings'
import { ensureDueSeries } from '@/lib/series'
import { buildReport, dayStart, type ReportTask } from '@/lib/report'
import { cn } from '@/utilities/cn'

import { MentionText } from '@/components/board/comments/MentionText'
import { Avatar } from '@/components/shell/Avatar'
import { CreateProject } from '@/components/shell/CreateDialogs'
import { Card, EmptyState } from '@/components/shell/Page'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { localizeDigits } from '@/lib/i18n/digits'
import { timeAgo } from '@/lib/i18n/relative'

import { ActivityMap, type ActivityWeek } from './ActivityMap'
import { CalendarLink } from './CalendarLink'
import { NameForm } from './NameForm'
import { tasksHref } from '@/lib/taskFilters'
import { getProjectStats } from '@/lib/workspace'

import { SortablePins } from '@/components/shell/SortablePins'
import { ProjectCard } from './ProjectCard'
import { pageContext } from './session'
import { UpcomingList, type UpcomingItem } from './UpcomingList'
import { WeekBoard } from './WeekBoard'
import { withoutOwnMention } from './withoutOwnMention'
import { DAY, occurrences, parseRecurrence } from '@/lib/recurrence'

export const metadata: Metadata = { title: 'Dashboard' }

const MoreLink: React.FC<{ href: string; label: string }> = ({ href, label }) => (
  <Link
    className="flex min-h-9 shrink-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
    href={href}
  >
    {label}
    <ArrowLeft aria-hidden className="size-4 ltr:rotate-180" strokeWidth={1.5} />
  </Link>
)

const SectionHead: React.FC<{ all: string; title: string }> = ({ all, title }) => (
  <div className="mb-2 flex items-center justify-between">
    <h2 className="font-medium">{title}</h2>
    <MoreLink href="/projects" label={all} />
  </div>
)

export default async function Dashboard() {
  const { locale, t, user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  await ensureDueSeries(payload)
  const now = Date.now()
  const projectIds = workspace.projects.map((p) => p.id)
  // My own work across every project I can read: what is late, what is next, what I finished.
  const tasks = projectIds.length
    ? await payload.find({
        collection: 'tasks',
        depth: 0,
        overrideAccess: false,
        pagination: false,
        select: {
          approvals: true,
          approved: true,
          approvers: true,
          archived: true,
          assignees: true,
          completed: true,
          completedAt: true,
          completedBy: true,
          createdAt: true,
          createdBy: true,
          dueDate: true,
          priority: true,
          project: true,
          status: true,
          title: true,
          updatedAt: true,
        },
        user,
        where: { project: { in: projectIds } },
      })
    : { docs: [] }
  // My day across every workspace (as on «تقویم من»): meetings I can see and my reminders.
  const todayFrom = dayStart(now)
  const todayTo = todayFrom + DAY
  // The rest of today and the seven days after it.
  const weekTo = todayTo + 7 * DAY
  const [meetingsSoon, remindersFound] = await Promise.all([
    // A month ahead: today's are counted, and the nearest one shows at the top.
    loadMeetings(user, { from: new Date(todayFrom).toISOString(), to: new Date(todayFrom + 30 * DAY).toISOString() }),
    // My reminders until then, and repeating ones still running (their occurrences are worked out below).
    payload.find({
      collection: 'project-reminders',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { allDay: true, exceptions: true, recurrence: true, start: true, title: true },
      user,
      where: {
        and: [
          { kind: { equals: 'reminder' } },
          { start: { less_than: new Date(weekTo).toISOString() } },
          { createdBy: { equals: user.id } },
          {
            or: [
              { start: { greater_than_equal: new Date(todayFrom).toISOString() } },
              {
                and: [
                  { repeats: { equals: true } },
                  {
                    or: [
                      { repeatUntil: { exists: false } },
                      { repeatUntil: { greater_than_equal: new Date(todayFrom).toISOString() } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    }),
  ])
  const reminders = remindersFound.docs.flatMap((r) => {
    const rule = parseRecurrence(r.recurrence)
    const starts = rule
      ? occurrences(rule, r.start, todayFrom, weekTo, { exceptions: r.exceptions }).map((at) => at.getTime())
      : [Date.parse(r.start)].filter((at) => at >= todayFrom)
    return starts.map((at) => ({ allDay: Boolean(r.allDay), at, id: r.id, title: r.title }))
  })
  // Repeating reminders count once a day.
  const remindersToday = new Set(reminders.filter((r) => r.at < todayTo).map((r) => r.id)).size
  const meetingsToday = meetingsSoon.filter((m) => Date.parse(m.start) < todayTo).length
  // My meetings that are not over, soonest first. One with no attendee list is for everyone who can see it.
  const myMeetings = meetingsSoon
    .filter((m) => !m.attendees.length || m.createdBy === user.id || m.attendees.some((a) => a.user === user.id))
    .filter((m) => (m.end ? Date.parse(m.end) : Date.parse(m.start) + 60 * 60 * 1000) > now)
    .sort((a, b) => a.start.localeCompare(b.start))
  // The one at the top: running now, else the next to start.
  const nextMeeting = myMeetings[0]

  // Every pinned project, in the order the user arranged them (`workspace.projects` lists them that way).
  const pinned = workspace.projects.filter((p) => p.pinned)
  const projectStats = await getProjectStats(user, pinned.map((p) => p.id))
  const report = buildReport(tasks.docs as ReportTask[], {
    calendar: locale === 'fa' ? 'persian' : 'gregory',
    days: 7,
    me: user.id,
    mine: true,
    now,
  })

  const tag = locale === 'fa' ? 'fa-IR' : 'en-US'
  const num = (value: number) => formatNumber(value, locale)
  const today = dayStart(now)
  const dueToday = report.urgent.filter((task) => dayStart(task.due) === today).length
  const dueTomorrow = report.urgent.filter((task) => dayStart(task.due) === today + DAY).length
  const short = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', timeZone: 'Asia/Tehran' })
  const weekday = new Intl.DateTimeFormat(tag, { timeZone: 'Asia/Tehran', weekday: 'narrow' })
  const weekdayLong = new Intl.DateTimeFormat(tag, {
    timeZone: 'Asia/Tehran',
    weekday: locale === 'fa' ? 'long' : 'short',
  })
  const clock = new Intl.DateTimeFormat(tag, { hour: '2-digit', hour12: false, minute: '2-digit', timeZone: 'Asia/Tehran' })
  const longDay = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', timeZone: 'Asia/Tehran', weekday: 'long' })
  const projectById = new Map(workspace.projects.map((p) => [p.id, p]))
  // The sign follows the locale («٪» or «%»).
  const percent = new Intl.NumberFormat(tag, { maximumFractionDigits: 0, style: 'percent' })

  // My calendar week: Saturday to Friday in Farsi, Sunday to Saturday in English (as in the calendar).
  const dayOfWeek = new Date(todayFrom + 12 * 60 * 60 * 1000).getUTCDay()
  const weekFrom = today - ((dayOfWeek + (locale === 'fa' ? 1 : 0)) % 7) * DAY
  const finished = tasks.docs
    .filter(
      (task) =>
        task.completed &&
        task.completedAt &&
        (Number(relId(task.completedBy)) === user.id || task.assignees?.some((a) => Number(relId(a)) === user.id)),
    )
    .map((task) => Date.parse(task.completedAt!))
  const doneIn = (from: number, to: number) => finished.filter((at) => at >= from && at < to).length
  const doneThisWeek = doneIn(weekFrom, now + 1)
  // The activity map: 26 weeks ending with this one (a narrow card shows the last 13).
  const doneByDay = new Map<number, number>()
  for (const at of finished) doneByDay.set(dayStart(at), (doneByDay.get(dayStart(at)) ?? 0) + 1)
  const monthName = new Intl.DateTimeFormat(tag, { month: 'short', timeZone: 'Asia/Tehran' })
  // «۱۸ آذر: ۱۰ کار», the tooltip of a day.
  const dayTip = (day: number, count: number) =>
    `${short.format(day)}: ${t(count === 1 ? 'dash.activity.one' : 'dash.activity.count', { n: num(count) })}`
  const activity: ActivityWeek[] = Array.from({ length: 26 }, (_, w) => {
    const from = weekFrom - (25 - w) * 7 * DAY
    const month = monthName.format(from + 6 * DAY)
    return {
      days: Array.from({ length: 7 }, (_, d) => {
        const key = from + d * DAY
        const count = doneByDay.get(key) ?? 0
        return { count, future: key > today, key, title: dayTip(key, count), today: key === today }
      }),
      month: month === monthName.format(from - DAY) ? null : month,
    }
  })
  const doneInMap = (weeks: number) => doneIn(weekFrom - (weeks - 1) * 7 * DAY, now + 1)
  // Share of my week's work that is finished: done this week against what is still open.
  const rate = doneThisWeek + report.open ? Math.round((doneThisWeek / (doneThisWeek + report.open)) * 100) : 0
  // Against last week up to the same moment, so a week that has just begun is compared fairly.
  const change = doneThisWeek - doneIn(weekFrom - 7 * DAY, now - 7 * DAY)
  // What I have to act on: my late cards and the ones waiting for my approval, oldest date first.
  const approvalIds = new Set(report.approvals.map((task) => task.id))
  const focus = [
    ...report.approvals.map((task) => ({
      ...task,
      approval: true,
      date: Date.parse(task.dueDate ?? task.completedAt ?? task.updatedAt),
    })),
    ...report.urgent
      .filter((task) => task.due < now && !approvalIds.has(task.id))
      .map((task) => ({ ...task, approval: false, date: task.due })),
  ].sort((a, b) => a.date - b.date)

  // Others' comments that concern me: a mention, a reply to mine, or one on a card of mine.
  const cardById = new Map(tasks.docs.filter((task) => !task.archived).map((task) => [task.id, task]))
  const myCards = [...cardById.values()].filter((task) => task.assignees?.some((a) => Number(relId(a)) === user.id))
  const myComments = projectIds.length
    ? await payload.find({
        collection: 'comments',
        depth: 0,
        limit: 200,
        overrideAccess: false,
        select: {},
        sort: '-createdAt',
        user,
        where: { and: [{ author: { equals: user.id } }, { project: { in: projectIds } }] },
      })
    : { docs: [] }
  const mine = new Set(myComments.docs.map((c) => c.id))
  const news = projectIds.length
    ? await payload.find({
        collection: 'comments',
        depth: 0,
        limit: 12,
        overrideAccess: false,
        sort: '-createdAt',
        user,
        where: {
          and: [
            { project: { in: projectIds } },
            { author: { not_equals: user.id } },
            {
              or: [
                { mentions: { in: [user.id] } },
                ...(mine.size ? [{ parent: { in: [...mine] } }] : []),
                ...(myCards.length ? [{ task: { in: myCards.map((task) => task.id) } }] : []),
              ],
            },
          ],
        },
      })
    : { docs: [] }
  const personById = new Map(workspace.teammates.map((p) => [p.id, p]))
  const mentionable = workspace.teammates.map((p) => ({ ...p, display: p.name?.trim() || p.mobile }))
  const myDisplay = user.name?.trim() || user.mobile
  // What waits for others: open cards I handed over, and finished ones of mine someone still has to approve.
  const waiting = [...cardById.values()]
    .flatMap((task) => {
      const ids = (value: unknown[] | null | undefined) => (value ?? []).map((v) => Number(relId(v)))
      const assignees = ids(task.assignees)
      const authored = Number(relId(task.createdBy)) === user.id
      const approval = task.status === 'done'
      if (approval ? task.approved || approvalIds.has(task.id) : task.completed) return []
      const people = approval
        ? authored || assignees.includes(user.id)
          ? ids(task.approvers).filter((id) => id !== user.id && !ids(task.approvals).includes(id))
          : []
        : authored && !assignees.includes(user.id)
          ? assignees
          : []
      if (!people.length) return []
      const date = task.dueDate ? Date.parse(task.dueDate) : null
      return [{ approval, date, late: !approval && date !== null && date < now, people, task }]
    })
    .sort((a, b) => (a.date ?? Infinity) - (b.date ?? Infinity) || a.task.id - b.task.id)
  const inbox = news.docs.flatMap((comment) => {
    const task = cardById.get(Number(relId(comment.task)))
    if (!task) return [] // archived
    const mentioned = comment.mentions?.some((m) => Number(relId(m)) === user.id)
    const reply = mine.has(Number(relId(comment.parent)))
    const kind: MessageKey = mentioned ? 'dash.inbox.mention' : reply ? 'dash.inbox.reply' : 'dash.inbox.comment'
    // No badge for my own name: the row says I was mentioned.
    const mentions = (comment.mentions ?? []).map((m) => Number(relId(m))).filter((id) => id !== user.id)
    const body = comment.body ?? ''
    const others = mentionable.filter((p) => mentions.includes(p.id)).map((p) => p.display)
    const text = mentioned ? withoutOwnMention(body, myDisplay, others) : body
    return [{ author: personById.get(Number(relId(comment.author))), comment, kind, mentions, task, text }]
  })

  // The figures that ask for something today.
  const figures = [
    {
      href: tasksHref({ assignee: ['me'], due: 'overdue' }),
      label: t('dash.stat.overdue'),
      late: true,
      value: report.overdue,
    },
    { href: tasksHref({ approval: 'mine', status: ['done'] }), label: t('dash.stat.approval'), value: report.awaiting },
    { href: tasksHref({ assignee: ['me'], due: 'today' }), label: t('dash.stat.today'), value: dueToday },
    { href: tasksHref({ assignee: ['me'], due: 'tomorrow' }), label: t('dash.stat.tomorrow'), value: dueTomorrow },
    { calendar: 'meeting' as const, label: t('dash.stat.meetings'), value: meetingsToday },
    { calendar: 'reminder' as const, label: t('dash.stat.reminders'), value: remindersToday },
  ]
  // The box lines up with the figure cards under it: one card wide, two where a card is too narrow.
  const meetingBox =
    'flex h-10 w-full min-w-0 items-center rounded-[10px] border px-3 text-sm transition-colors hover:border-foreground/20 sm:w-[calc((100%-0.75rem)/2)] lg:w-[calc((100%-5rem)/6*2+1rem)] 2xl:w-[calc((100%-5rem)/6)]'
  const live = nextMeeting && Date.parse(nextMeeting.start) <= now
  // «امروز، ۱۱:۰۰», «فردا، ۱۱:۰۰», then the date (`full`: with its weekday, for the tooltip).
  const dayLabel = (at: number, format = longDay) => {
    const days = Math.round((dayStart(at) - today) / DAY)
    const day =
      days === 0 || days === 1
        ? new Intl.RelativeTimeFormat(tag, { numeric: 'auto' }).format(days, 'day')
        : format.format(at)
    return `${day.charAt(0).toUpperCase()}${day.slice(1)}`
  }
  const meetingWhen = (start: number, full = false) =>
    `${dayLabel(start, full ? longDay : short)}${locale === 'fa' ? '،' : ','} ${clock.format(start)}`

  // The days ahead: my open tasks by due time (late ones are in the focus list), meetings and reminders.
  const upcoming: UpcomingItem[] = [
    ...report.urgent
      .filter((task) => task.due >= now && task.due < weekTo)
      .map((task) => {
        const project = projectById.get(Number(relId(task.project)))
        return {
          at: task.due,
          href: `/projects/${project?.id}?card=${task.id}`,
          key: `t${task.id}`,
          kind: 'task' as const,
          sub: project?.name ?? '',
          time: clock.format(task.due),
          title: task.title,
        }
      }),
    ...myMeetings
      .filter((m) => Date.parse(m.start) < weekTo)
      .map((m) => ({
        at: Date.parse(m.start),
        href: `/meetings/${m.id}`,
        key: `m${m.id}`,
        kind: 'meeting' as const,
        sub: m.location || t('quick.meeting'),
        time: clock.format(Date.parse(m.start)),
        title: m.title,
      })),
    ...reminders
      .filter((r) => r.allDay || r.at >= now)
      .map((r) => ({
        at: r.at,
        href: `/calendar?view=w&type=reminder&reminder=${r.id}&at=${new Date(r.at).toISOString()}`,
        key: `r${r.id}-${r.at}`,
        kind: 'reminder' as const,
        sub: t('quick.reminder'),
        time: r.allDay ? '' : clock.format(r.at),
        title: r.title,
      })),
  ].sort((a, b) => a.at - b.at)
  const upcomingDays = [...Map.groupBy(upcoming, (item) => dayStart(item.at))].map(([day, items]) => ({
    items,
    label: dayLabel(day),
  }))

  return (
    <div className="flex flex-col gap-6">
      <header className="tb-rise flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-2xl leading-normal font-medium sm:text-[1.75rem]">
            <time dateTime={new Date(now).toISOString()}>{longDay.format(now)}</time>
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <bdi>{workspace.active.name}</bdi>
            {!report.overdue && !dueToday && !report.awaiting && (
              <>
                <span aria-hidden>·</span>
                <span>{t('dash.chip.clear')}</span>
              </>
            )}
          </p>
        </div>
        {nextMeeting ? (
          <Link
            className={cn(meetingBox, 'gap-2 bg-card')}
            href={`/meetings/${nextMeeting.id}`}
            title={`${t('dash.meeting.next')}: ${nextMeeting.title} (${meetingWhen(Date.parse(nextMeeting.start), true)})`}
          >
            {/* The pulse is quicker while the meeting is running. */}
            <span aria-hidden className="relative flex size-2.5 shrink-0">
              <span
                className="absolute inset-0 rounded-full bg-primary/60 motion-safe:animate-ping"
                style={{ animationDuration: live ? '1.2s' : '2.4s' }}
              />
              <span className="relative size-2.5 rounded-full bg-primary" />
            </span>
            <bdi className="min-w-0 flex-1 truncate font-medium [[dir=ltr]_&]:text-left [[dir=rtl]_&]:text-right">{nextMeeting.title}</bdi>
            <span className={cn('shrink-0 text-xs', live ? 'font-medium text-primary' : 'text-muted-foreground')}>
              {live ? t('meetings.status.live') : meetingWhen(Date.parse(nextMeeting.start))}
            </span>
          </Link>
        ) : (
          <Link
            className={cn(meetingBox, 'text-muted-foreground hover:text-foreground')}
            href="/meetings"
          >
            {t('dash.meeting.none')}
          </Link>
        )}
      </header>

      {!user.name && (
        <Card className="tb-rise p-5">
          <h2 className="font-medium">{t('dash.name.title')}</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">{t('dash.name.body')}</p>
          <NameForm />
        </Card>
      )}

      {workspace.plan && (
        <section className="tb-rise flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-2xl border px-5 py-4">
          <div className="max-w-3xl min-w-0 text-sm leading-6">
            <h2 className="font-medium">{t('plan.free')}</h2>
            <p className="text-muted-foreground">{t('dash.free.body')}</p>
            <p className="text-muted-foreground">
              {t('dash.free.mobile')}:{' '}
              <bdi className="text-foreground tabular-nums" dir="ltr">
                {localizeDigits(user.mobile.replace(/^\+98/, '0'), locale)}
              </bdi>
            </p>
          </div>
          {workspace.canCreateProject && <CreateProject allowed />}
        </section>
      )}

      <section aria-label={t('nav.dashboard')} className="tb-rise" style={{ animationDelay: '40ms' }}>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-6 lg:gap-4">
          {figures.map(({ calendar, href, label, late, value }) => {
            const className =
              'flex h-full flex-col justify-between gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-foreground/20'
            const body = (
              <>
                <span className="text-sm text-muted-foreground">{label}</span>
                <span
                  className={cn(
                    'text-[1.75rem] leading-9 font-medium tabular-nums',
                    !value ? 'text-muted-foreground' : late && 'text-destructive-foreground',
                  )}
                >
                  {num(value)}
                </span>
              </>
            )
            return (
              <li key={label}>
                {calendar ? (
                  <CalendarLink className={className} kind={calendar}>
                    {body}
                  </CalendarLink>
                ) : (
                  <Link className={className} href={href}>
                    {body}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-3">
        {/* My week as a small board: a column per day, a card per finished task. */}
        <Card className="tb-rise @container flex min-w-0 flex-col p-5" style={{ animationDelay: '80ms' }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-medium">{t('dash.week.title')}</h2>
              <p className="text-sm text-muted-foreground">{t('dash.week.hint')}</p>
            </div>
            <p className="text-sm text-muted-foreground">
              {t('dash.week.rate')}{' '}
              <span className="font-medium text-foreground tabular-nums">{percent.format(rate / 100)}</span>
            </p>
          </div>
          <div className="mt-4 mb-5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-[2rem] leading-10 font-medium tabular-nums">{num(doneThisWeek)}</span>
            <span className="text-sm">{t('dash.week.done')}</span>
            <span
              className={cn(
                'text-sm',
                change > 0 ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {change === 0
                ? t('dash.week.same')
                : t(change > 0 ? 'dash.week.more' : 'dash.week.less', { n: num(Math.abs(change)) })}
            </span>
          </div>
          <WeekBoard
            days={Array.from({ length: 7 }, (_, i) => {
              const from = weekFrom + i * DAY
              const count = doneIn(from, from + DAY)
              return {
                count,
                future: from > today,
                key: from,
                label: num(count),
                long: weekdayLong.format(from),
                narrow: weekday.format(from),
                title: from > today ? short.format(from) : dayTip(from, count),
                today: from === today,
              }
            })}
          />
        </Card>

        {/* My activity: a square per day, stronger the more I finished. */}
        <Card className="tb-rise @container flex min-w-0 flex-col p-5" style={{ animationDelay: '100ms' }}>
          <h2 className="font-medium">{t('dash.activity.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('dash.activity.hint')}</p>
          <div className="mt-4 mb-5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            {([[13, 'dash.activity.quarter', '@lg:hidden'], [26, 'dash.activity.half', 'hidden @lg:inline']] as const).map(
              ([weeks, key, shown]) => (
                <React.Fragment key={weeks}>
                  <span className={cn('text-[2rem] leading-10 font-medium tabular-nums', shown)}>
                    {num(doneInMap(weeks))}
                  </span>
                  <span className={cn('text-sm', shown)}>{t(key)}</span>
                </React.Fragment>
              ),
            )}
          </div>
          <ActivityMap
            label={`${t('dash.activity.title')}: ${t('dash.activity.hint')}`}
            less={t('dash.activity.less')}
            more={t('dash.activity.more')}
            weekdays={Array.from({ length: 7 }, (_, i) => weekday.format(weekFrom + i * DAY))}
            weeks={activity}
          />
        </Card>

        {/* The days ahead: what is due, my meetings and my reminders. */}
        <Card className="tb-rise flex min-w-0 flex-col p-5" style={{ animationDelay: '120ms' }}>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-medium">{t('dash.upcoming.title')}</h2>
              <p className="text-sm text-muted-foreground">{t('dash.upcoming.hint')}</p>
            </div>
            <MoreLink href="/calendar?view=l" label={t('dash.viewAll')} />
          </div>
          {upcomingDays.length ? (
            <UpcomingList days={upcomingDays} />
          ) : (
            <p className="my-auto py-8 text-center text-sm text-muted-foreground">{t('dash.upcoming.none')}</p>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-3">
        {/* My focus: my late tasks and those waiting for my approval, oldest first. */}
        <Card className="tb-rise flex min-w-0 flex-col p-5" style={{ animationDelay: '160ms' }}>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-medium">{t('dash.focus.title')}</h2>
              <p className="text-sm text-muted-foreground">{t('dash.focus.hint')}</p>
            </div>
            <MoreLink href={tasksHref({ due: 'followup', status: [] })} label={t('dash.viewAll')} />
          </div>
          {focus.length ? (
            <ul className="-mx-2 flex max-h-80 flex-col gap-0.5 overflow-y-auto">
              {focus.map((task) => {
                const project = projectById.get(Number(relId(task.project)))
                return (
                  <li key={task.id}>
                    <Link
                      className="flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-muted"
                      href={`/projects/${project?.id}?card=${task.id}`}
                    >
                      <span aria-hidden className="size-2 shrink-0 rounded-full bg-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-sm leading-6">
                          <bdi className="truncate">{task.title}</bdi>
                          {asPriority(task.priority) === 'urgent' && (
                            <span
                              className={cn('shrink-0 rounded-md px-1.5 text-xs leading-5 font-medium', PRIORITY_CHIP.urgent)}
                            >
                              {t('ptasks.priority.urgent')}
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-xs leading-5 text-muted-foreground">
                          <bdi>{project?.name}</bdi>
                        </span>
                      </span>
                      <span className="shrink-0 text-end">
                        <span
                          className={cn(
                            'block text-sm leading-6 tabular-nums',
                            !task.approval && 'text-destructive-foreground',
                          )}
                        >
                          {short.format(task.date)}
                        </span>
                        <span className="block text-xs leading-5 text-muted-foreground">
                          {t(task.approval ? 'dash.focus.approval' : 'dash.focus.late')}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="my-auto py-8 text-center text-sm text-muted-foreground">{t('dash.focus.none')}</p>
          )}
        </Card>

        {/* Waiting for others: cards I handed over and approvals I am waiting for. */}
        <Card className="tb-rise min-w-0 p-5" style={{ animationDelay: '180ms' }}>
          <h2 className="font-medium">{t('dash.waiting.title')}</h2>
          <p className="mb-3 text-sm text-muted-foreground">{t('dash.waiting.hint')}</p>
          {waiting.length ? (
            <ul className="-mx-2 flex max-h-80 flex-col gap-0.5 overflow-y-auto">
              {waiting.map(({ approval, date, late, people, task }) => {
                const person = personById.get(people[0])
                return (
                  <li key={task.id}>
                    <Link
                      className="flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-muted"
                      href={`/projects/${Number(relId(task.project))}?card=${task.id}`}
                    >
                      <Avatar
                        className="size-8"
                        id={people[0]}
                        name={person?.name ?? '?'}
                        src={person?.avatarUrl ?? null}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm leading-6 [[dir=ltr]_&]:text-left [[dir=rtl]_&]:text-right" dir="auto">
                          {task.title}
                        </span>
                        <span className="block truncate text-xs leading-5 text-muted-foreground">
                          <bdi>{person?.name?.trim() || localizeDigits(person?.mobile ?? '?', locale)}</bdi>
                          {people.length > 1 &&
                            ` ${t('dash.waiting.more').replace('{n}', formatNumber(people.length - 1, locale))}`}
                        </span>
                      </span>
                      <span className="shrink-0 text-end">
                        {date !== null && (
                          <span
                            className={cn('block text-sm leading-6 tabular-nums', late && 'text-destructive-foreground')}
                          >
                            {short.format(date)}
                          </span>
                        )}
                        <span className="block text-xs leading-5 text-muted-foreground">
                          {t(
                            approval
                              ? 'dash.waiting.approval'
                              : late
                                ? 'dash.focus.late'
                                : date !== null
                                  ? 'dash.waiting.due'
                                  : 'dash.waiting.noDue',
                          )}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('dash.waiting.none')}</p>
          )}
        </Card>

        {/* New for me: what others wrote that waits for my answer. */}
        <Card className="tb-rise min-w-0 p-5" style={{ animationDelay: '200ms' }}>
          <h2 className="mb-3 font-medium">{t('dash.inbox.title')}</h2>
          {inbox.length ? (
            <ul className="-mx-2 flex max-h-80 flex-col gap-0.5 overflow-y-auto">
              {inbox.map(({ author, comment, kind, mentions, task, text }) => (
                <li key={comment.id}>
                  <Link
                    className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-muted"
                    href={`/projects/${Number(relId(task.project))}?card=${task.id}`}
                  >
                    <Avatar
                      className="row-span-2 size-8 self-start"
                      id={author?.id ?? 0}
                      name={author?.name ?? '?'}
                      src={author?.avatarUrl ?? null}
                    />
                    <span className="truncate text-sm leading-6">
                      <bdi className="font-medium">{author?.name}</bdi>{' '}
                      <span className="text-muted-foreground">{t(kind)}</span>
                    </span>
                    <time
                      className="text-end text-xs text-muted-foreground tabular-nums"
                      dateTime={comment.createdAt}
                    >
                      {timeAgo(comment.createdAt, locale)}
                    </time>
                    <span className="col-span-2 col-start-2 flex min-w-0 flex-col sm:max-xl:flex-row sm:max-xl:items-baseline sm:max-xl:gap-4">
                      <span className="min-w-0 flex-1 truncate text-sm leading-6">
                        <bdi>
                          {text ? (
                            <MentionText members={mentionable} mentions={mentions} text={text} />
                          ) : (
                            !comment.body && t('dash.inbox.file')
                          )}
                        </bdi>
                      </span>
                      <span className="truncate text-xs leading-5 text-muted-foreground sm:max-xl:max-w-[45%]">
                        <bdi>{task.title}</bdi>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('dash.inbox.none')}</p>
          )}
        </Card>
      </div>

      {pinned.length > 0 && (
        <section className="mt-2">
          <SectionHead all={t('dash.viewAll')} title={t('dash.pinnedProjects')} />
          <SortablePins
            className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
            items={pinned.map((project) => ({
              id: project.id,
              card: <ProjectCard people={workspace.teammates} project={project} stats={projectStats.get(project.id)} />,
            }))}
          />
        </section>
      )}

      {!workspace.projects.length && <EmptyState icon={FolderKanban} text={t('dash.noProjects')} />}
    </div>
  )
}
