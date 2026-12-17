import configPromise from '@payload-config'
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CircleDot,
  FolderKanban,
  Users,
  MessageSquare,
  Network,
  Sparkles,
  Stamp,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { PRIORITY_DOT } from '@/components/board/priority'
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

import { NameForm } from './NameForm'
import { tasksHref } from '@/lib/taskFilters'
import { getProjectStats } from '@/lib/workspace'

import { SortablePins } from '@/components/shell/SortablePins'
import { ProjectCard } from './ProjectCard'
import { ProjectTile } from './ProjectTile'
import { pageContext } from './session'
import { occurrences, parseRecurrence } from '@/lib/recurrence'

export const metadata: Metadata = { title: 'Dashboard' }

const greetingKey = (): MessageKey => {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Tehran',
    }).format(new Date()),
  )
  if (hour < 5 || hour >= 21) return 'dash.greeting.night'
  if (hour < 12) return 'dash.greeting.morning'
  if (hour < 17) return 'dash.greeting.day'
  return 'dash.greeting.evening'
}

const SectionHead: React.FC<{ all: string; title: string }> = ({ all, title }) => (
  <div className="mb-3 flex items-center justify-between">
    <h2 className="text-lg font-bold">{title}</h2>
    <Link className="flex min-h-9 items-center gap-1 text-sm text-primary hover:underline" href="/projects">
      {all}
      <ArrowLeft aria-hidden className="size-4 ltr:rotate-180" />
    </Link>
  </div>
)

export default async function Dashboard() {
  const { locale, t, user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  await ensureDueSeries(payload)
  const now = Date.now()
  const projectIds = workspace.projects.map((p) => p.id)
  const [mindmaps, tasks] = await Promise.all([
    payload.count({ collection: 'mindmaps', overrideAccess: false, user, where: { trashedAt: { exists: false } } }),
    // My own work across every project I can read: what is late, what is next, what I finished.
    projectIds.length
      ? payload.find({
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
      : { docs: [] },
  ])
  // My day across every workspace (as on «تقویم من»): meetings I can see and my reminders.
  const todayFrom = dayStart(now)
  const todayTo = todayFrom + 24 * 60 * 60 * 1000
  const [meetingsSoon, remindersFound] = await Promise.all([
    loadMeetings(user, { from: new Date(todayFrom).toISOString(), to: new Date(todayTo).toISOString() }),
    // Today's own reminders, and repeating ones still running (counted by their occurrences).
    payload.find({
      collection: 'project-reminders',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: { end: true, exceptions: true, recurrence: true, start: true },
      user,
      where: {
        and: [
          { kind: { equals: 'reminder' } },
          { start: { less_than: new Date(todayTo).toISOString() } },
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
  const remindersToday = remindersFound.docs.filter((r) => {
    const rule = parseRecurrence(r.recurrence)
    if (!rule) return Date.parse(r.start) >= todayFrom
    return occurrences(rule, r.start, todayFrom, todayTo, { exceptions: r.exceptions, limit: 1 }).length > 0
  }).length
  const meetingsToday = meetingsSoon.filter((m) => Date.parse(m.start) < todayTo).length
  // The nearest of today's meetings: one running now, else the next to start today.
  const nextMeeting = meetingsSoon
    .filter((m) => Date.parse(m.start) < todayTo)
    .filter((m) => (m.end ? Date.parse(m.end) : Date.parse(m.start) + 60 * 60 * 1000) > now)
    .sort((a, b) => a.start.localeCompare(b.start))[0]

  // A project is as recent as its latest card edit, or its own if that is later.
  const activity = new Map(workspace.projects.map((p) => [p.id, Date.parse(p.updatedAt)]))
  for (const task of tasks.docs) {
    const id = Number(relId(task.project))
    activity.set(id, Math.max(activity.get(id) ?? 0, Date.parse(task.updatedAt)))
  }
  const byActivity = [...workspace.projects].sort((a, b) => activity.get(b.id)! - activity.get(a.id)!)
  // Every pinned project shows, however quiet; the rest fill the recent list.
  // (in the order the user arranged them: `workspace.projects` lists pinned ones that way)
  const pinned = workspace.projects.filter((p) => p.pinned)
  const recent = byActivity.filter((p) => !p.pinned).slice(0, 8)
  const projectStats = await getProjectStats(user, [...pinned, ...recent].map((p) => p.id))
  const report = buildReport(tasks.docs as ReportTask[], {
    calendar: locale === 'fa' ? 'persian' : 'gregory',
    days: 7,
    me: user.id,
    mine: true,
    now,
  })
  const firstName = user.name?.split(' ')[0]

  const tag = locale === 'fa' ? 'fa-IR' : 'en-US'
  const num = (value: number) => formatNumber(value, locale)
  const today = dayStart(now)
  const dueToday = report.urgent.filter((task) => dayStart(task.due) === today).length
  const short = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', timeZone: 'Asia/Tehran' })
  const weekday = new Intl.DateTimeFormat(tag, { timeZone: 'Asia/Tehran', weekday: 'narrow' })
  const clock = new Intl.DateTimeFormat(tag, { hour: '2-digit', hour12: false, minute: '2-digit', timeZone: 'Asia/Tehran' })
  const longDay = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', timeZone: 'Asia/Tehran', weekday: 'long' })
  const projectById = new Map(workspace.projects.map((p) => [p.id, p]))
  // The sign follows the locale («٪» or «%»).
  const percent = new Intl.NumberFormat(tag, { maximumFractionDigits: 0, style: 'percent' })

  // Share of my week's work that is finished: done this week against what is still open.
  const rate = report.done + report.open ? Math.round((report.done / (report.done + report.open)) * 100) : 0
  const change = report.done - report.donePrevious
  const peak = Math.max(1, ...report.bins.map((b) => b.done))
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
  const inbox = news.docs.flatMap((comment) => {
    const task = cardById.get(Number(relId(comment.task)))
    if (!task) return [] // archived
    const mentioned = comment.mentions?.some((m) => Number(relId(m)) === user.id)
    const reply = mine.has(Number(relId(comment.parent)))
    const kind: MessageKey = mentioned ? 'dash.inbox.mention' : reply ? 'dash.inbox.reply' : 'dash.inbox.comment'
    return [{ author: personById.get(Number(relId(comment.author))), comment, kind, task }]
  })

  const stats = [
    {
      href: tasksHref({ assignee: ['me'], due: 'overdue' }),
      icon: AlertTriangle,
      label: t('dash.stat.overdue'),
      tone: 'from-rose-500/15 text-rose-600 dark:text-rose-400',
      value: num(report.overdue),
    },
    {
      href: tasksHref({ approval: 'mine', status: ['done'] }),
      icon: Stamp,
      label: t('dash.stat.approval'),
      tone: 'from-amber-500/15 text-amber-600 dark:text-amber-400',
      value: num(report.awaiting),
    },
    {
      href: tasksHref({ assignee: ['me'], due: 'today' }),
      icon: CalendarClock,
      label: t('dash.stat.today'),
      tone: 'from-violet-500/15 text-violet-600 dark:text-violet-400',
      value: num(dueToday),
    },
    {
      href: '/calendar?view=d',
      icon: Users,
      label: t('dash.stat.meetings'),
      tone: 'from-orange-500/15 text-orange-600 dark:text-orange-400',
      value: num(meetingsToday),
    },
    {
      href: '/calendar?view=d',
      icon: BellRing,
      label: t('dash.stat.reminders'),
      tone: 'from-yellow-500/15 text-yellow-600 dark:text-yellow-400',
      value: num(remindersToday),
    },
    {
      href: tasksHref({ assignee: ['me'] }),
      icon: CircleDot,
      label: t('dash.stat.open'),
      tone: 'from-sky-500/15 text-sky-600 dark:text-sky-400',
      value: num(report.open),
    },
    {
      href: tasksHref({ assignee: ['mine'], status: ['done'] }),
      icon: CheckCircle2,
      label: t('dash.stat.done'),
      tone: 'from-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      value: num(report.totalDone),
    },
    {
      href: '/mindmaps',
      icon: Network,
      label: t('dash.stat.mindmaps'),
      tone: 'from-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400',
      value: num(mindmaps.totalDocs),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      {/* Greeting: one compact strip with what needs me today. */}
      <section className="tb-rise relative overflow-hidden rounded-3xl bg-indigo-950 px-5 py-4 text-white sm:px-6">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(50%_120%_at_0%_0%,oklch(55%_0.24_285/.75),transparent),radial-gradient(40%_120%_at_100%_100%,oklch(55%_0.2_250/.5),transparent)]"
        />
        <div aria-hidden className="tb-float absolute -end-6 -top-8 size-24 rounded-full border border-white/10" />
        <div className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 items-center gap-3">
            {workspace.active.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="" className="h-9 max-w-24 shrink-0 rounded-lg bg-white/90 object-contain p-0.5" src={workspace.active.logoUrl} />
            )}
            <div className="min-w-0">
              <h1 className="truncate text-lg font-extrabold sm:text-xl">
                {t(greetingKey())}
                {firstName ? `${locale === 'fa' ? '،' : ','} ${firstName}` : ''}
              </h1>
              <p className="truncate text-xs text-indigo-200/90 sm:text-sm">
                {workspace.active.name}
              </p>
            </div>
          </div>
          <ul className="flex flex-wrap gap-2">
            {nextMeeting && (
              <li>
                <Link
                  className="flex min-h-8 max-w-72 items-center gap-2 rounded-full bg-orange-400/20 ps-2 pe-3 text-xs font-semibold text-orange-50 ring-1 ring-white/15 backdrop-blur transition-colors hover:bg-white/20"
                  href={`/meetings/${nextMeeting.id}`}
                  title={nextMeeting.title}
                >
                  {/* A live dot: it pulses, faster while the meeting is running. */}
                  <span className="relative grid size-5 place-items-center">
                    <span
                      className={cn(
                        'absolute inset-0 rounded-full bg-orange-300/60 motion-safe:animate-ping',
                        Date.parse(nextMeeting.start) <= now ? '[animation-duration:1.2s]' : '[animation-duration:2.4s]',
                      )}
                    />
                    <Users aria-hidden className="relative size-3.5" />
                  </span>
                  <span className="truncate">{nextMeeting.title}</span>
                  <span className="shrink-0 font-normal text-orange-100/90 tabular-nums">
                    {Date.parse(nextMeeting.start) <= now
                      ? t('meetings.status.live')
                      : clock.format(Date.parse(nextMeeting.start))}
                  </span>
                </Link>
              </li>
            )}
            {dueToday > 0 && (
              <li>
                <Link
                  className="flex min-h-8 items-center gap-1.5 rounded-full bg-amber-400/20 px-3 text-xs font-semibold text-amber-50 ring-1 ring-white/15 backdrop-blur transition-colors hover:bg-white/20"
                  href={tasksHref({ assignee: ['me'], due: 'today' })}
                >
                  <CalendarClock aria-hidden className="size-3.5" />
                  {t('dash.chip.today', { n: num(dueToday) })}
                </Link>
              </li>
            )}
            {!report.overdue && !dueToday && !report.awaiting && (
              <li className="flex min-h-8 items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 text-xs font-semibold text-emerald-50 ring-1 ring-white/15">
                <CheckCircle2 aria-hidden className="size-3.5" />
                {t('dash.chip.clear')}
              </li>
            )}
            <li>
              <Link
                className="flex min-h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-semibold ring-1 ring-white/15 backdrop-blur transition-colors hover:bg-white/20"
                href="/calendar"
              >
                <CalendarDays aria-hidden className="size-3.5" />
                <time dateTime={new Date(now).toISOString()}>{longDay.format(now)}</time>
              </Link>
            </li>
          </ul>
        </div>
      </section>

      {!user.name && (
        <Card className="tb-rise p-5 sm:p-6">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Sparkles aria-hidden className="size-5" />
            </span>
            <div>
              <h2 className="font-bold">{t('dash.name.title')}</h2>
              <p className="text-sm text-muted-foreground">{t('dash.name.body')}</p>
            </div>
          </div>
          <NameForm />
        </Card>
      )}

      {workspace.plan && (
        <Card className="tb-rise relative overflow-hidden p-6 sm:p-8">
          <div
            aria-hidden
            className="absolute inset-0 bg-[radial-gradient(60%_80%_at_100%_0%,color-mix(in_oklch,var(--warning)_16%,transparent),transparent)]"
          />
          <div className="relative flex flex-col gap-3">
            <span className="w-fit rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
              {t('plan.free')}
            </span>
            <h2 className="text-xl font-extrabold">{t('dash.free.title')}</h2>
            <p className="max-w-2xl leading-8 text-muted-foreground">{t('dash.free.body')}</p>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm">
                {t('dash.free.mobile')}:{' '}
                <bdi className="font-bold tabular-nums" dir="ltr">
                  {localizeDigits(user.mobile.replace(/^\+98/, '0'), locale)}
                </bdi>
              </p>
              {workspace.canCreateProject && <CreateProject allowed />}
            </div>
          </div>
        </Card>
      )}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        {stats.map(({ href, icon: Icon, label, tone, value }, i) => (
          <li key={label} className="tb-rise" style={{ animationDelay: `${60 + i * 40}ms` }}>
            <Link
              className="group flex h-full min-w-0 flex-col gap-3 rounded-3xl border bg-card p-4 transition-colors hover:border-primary/30 xl:p-3.5"
              href={href}
              title={label}
            >
              <span
                className={`grid size-10 place-items-center rounded-2xl bg-gradient-to-br to-transparent xl:size-9 xl:rounded-xl ${tone}`}
              >
                <Icon aria-hidden className="size-5" />
              </span>
              <span>
                <span className="block text-3xl font-black tabular-nums xl:text-2xl">{value}</span>
                <span className="mt-0.5 block truncate text-sm text-muted-foreground xl:text-xs">{label}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {/* My focus: my late tasks and those waiting for my approval, oldest first. */}
        <Card className="tb-rise flex min-w-0 flex-col p-5" style={{ animationDelay: '380ms' }}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3">
            <h2 className="flex items-center gap-2 font-bold">
              <span className="grid size-8 place-items-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <Target aria-hidden className="size-4" />
              </span>
              {t('dash.focus.title')}
            </h2>
            <Link
              className="flex min-h-9 items-center gap-1 text-sm text-primary hover:underline"
              href={tasksHref({ due: 'followup', status: [] })}
            >
              <span className="text-xs text-muted-foreground">{t('dash.focus.hint')}</span>
              <ArrowLeft aria-hidden className="size-4 ltr:rotate-180" />
            </Link>
          </div>
          {focus.length ? (
            <ul className="-mx-2 flex max-h-72 flex-col overflow-y-auto">
              {focus.map((task) => {
                const project = projectById.get(Number(relId(task.project)))
                return (
                  <li key={task.id}>
                    <Link
                      className="group flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-accent"
                      href={`/projects/${project?.id}?card=${task.id}`}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'size-2.5 shrink-0 rounded-full transition-transform group-hover:scale-125',
                          PRIORITY_DOT[(task.priority as keyof typeof PRIORITY_DOT) ?? 'medium'] ?? PRIORITY_DOT.medium,
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{task.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{project?.name}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        <span
                          className={cn(
                            'rounded-md px-2 py-0.5 text-xs tabular-nums',
                            task.approval
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-destructive/10 text-destructive-foreground',
                          )}
                        >
                          {short.format(task.date)}
                        </span>
                        <span className="text-[0.65rem] text-muted-foreground">
                          {t(task.approval ? 'dash.focus.approval' : 'dash.focus.late')}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="my-auto flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
              <CheckCircle2 aria-hidden className="tb-float size-8 text-emerald-500" />
              {t('dash.focus.none')}
            </p>
          )}
        </Card>

        {/* New for me: what others wrote that waits for my answer. */}
        <Card className="tb-rise flex min-w-0 flex-col p-5" style={{ animationDelay: '405ms' }}>
          <h2 className="mb-3 flex min-h-9 items-center gap-2 font-bold">
            <span className="grid size-8 place-items-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <MessageSquare aria-hidden className="size-4" />
            </span>
            {t('dash.inbox.title')}
          </h2>
          {inbox.length ? (
            <ul className="-mx-2 flex max-h-72 flex-col overflow-y-auto">
              {inbox.map(({ author, comment, kind, task }) => (
                <li key={comment.id}>
                  <Link
                    className="flex items-start gap-3 rounded-xl p-2 transition-colors hover:bg-accent"
                    href={`/projects/${Number(relId(task.project))}?card=${task.id}`}
                  >
                    <Avatar className="size-8 shrink-0" id={author?.id ?? 0} name={author?.name ?? '?'} src={author?.avatarUrl ?? null} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium">
                          {author?.name}{' '}
                          <span className="text-xs font-normal text-muted-foreground">{t(kind)}</span>
                        </span>
                        <time className="shrink-0 text-[0.65rem] text-muted-foreground" dateTime={comment.createdAt}>
                          {timeAgo(comment.createdAt, locale)}
                        </time>
                      </span>
                      <span className="block truncate text-sm" dir="auto">
                        {comment.body ? (
                          <MentionText
                            members={mentionable}
                            mentions={(comment.mentions ?? []).map((m) => Number(relId(m)))}
                            text={comment.body}
                          />
                        ) : (
                          t('dash.inbox.file')
                        )}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{task.title}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="my-auto flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
              <MessageSquare aria-hidden className="tb-float size-8 text-sky-500" />
              {t('dash.inbox.none')}
            </p>
          )}
        </Card>

        {/* My week: what I finished, how that compares, and a bar per day. */}
        <Card className="tb-rise flex min-w-0 flex-col p-5 lg:col-span-2 xl:col-span-1" style={{ animationDelay: '430ms' }}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-bold">
              <span className="grid size-8 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 aria-hidden className="size-4" />
              </span>
              {t('dash.week.title')}
            </h2>
            <span className="text-xs text-muted-foreground">{t('dash.week.hint')}</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative grid size-20 shrink-0 place-items-center">
              <svg aria-hidden className="absolute inset-0 -rotate-90" viewBox="0 0 36 36">
                <circle className="stroke-muted" cx="18" cy="18" fill="none" r="15.5" strokeWidth="3.5" />
                <circle
                  className="tb-draw stroke-emerald-500"
                  cx="18"
                  cy="18"
                  fill="none"
                  pathLength={100}
                  r="15.5"
                  strokeDasharray={`${rate} 100`}
                  strokeLinecap="round"
                  strokeWidth="3.5"
                />
              </svg>
              <span className="text-sm font-black tabular-nums">
                <span className="sr-only">{t('dash.week.rate')}: </span>
                {percent.format(rate / 100)}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-3xl font-black tabular-nums">{num(report.done)}</p>
              <p className="text-sm text-muted-foreground">{t('dash.week.done')}</p>
              <p
                className={cn(
                  'mt-1 flex items-center gap-1 text-xs font-medium',
                  change > 0 ? 'text-emerald-600 dark:text-emerald-400' : change < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground',
                )}
              >
                {change > 0 && <TrendingUp aria-hidden className="size-3.5" />}
                {change < 0 && <TrendingDown aria-hidden className="size-3.5" />}
                {change === 0
                  ? t('dash.week.same')
                  : t(change > 0 ? 'dash.week.more' : 'dash.week.less', { n: num(Math.abs(change)) })}
              </p>
            </div>
          </div>
          <ol className="mt-auto flex h-20 items-end gap-1.5 pt-5" dir="ltr">
            {report.bins.map((bin, i) => (
              <li className="flex h-full flex-1 flex-col items-center justify-end gap-1" key={bin.from} title={`${short.format(bin.from)}: ${num(bin.done)}`}>
                <span
                  className={cn(
                    'tb-grow-y w-full rounded-md',
                    bin.from === today ? 'bg-emerald-500' : 'bg-emerald-500/35',
                  )}
                  style={{ animationDelay: `${480 + i * 45}ms`, height: `${Math.max(6, (bin.done / peak) * 100)}%` }}
                />
                <span className="text-[0.65rem] text-muted-foreground">{weekday.format(bin.from)}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {pinned.length > 0 && (
        <section className="tb-rise" style={{ animationDelay: '480ms' }}>
          <SectionHead all={t('dash.viewAll')} title={t('dash.pinnedProjects')} />
          <SortablePins
            className="tb-stagger grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            items={pinned.map((project) => ({
              id: project.id,
              card: <ProjectCard people={workspace.teammates} project={project} stats={projectStats.get(project.id)} />,
            }))}
          />
        </section>
      )}

      {(recent.length > 0 || !workspace.projects.length) && (
        <section className="tb-rise" style={{ animationDelay: '520ms' }}>
          <SectionHead all={t('dash.viewAll')} title={t('dash.recentProjects')} />
          {recent.length ? (
            <div className="tb-stagger grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {recent.map((project) => (
                <ProjectTile key={project.id} project={project} stats={projectStats.get(project.id)} />
              ))}
            </div>
          ) : (
            <EmptyState icon={FolderKanban} text={t('dash.noProjects')} />
          )}
        </section>
      )}
    </div>
  )
}
