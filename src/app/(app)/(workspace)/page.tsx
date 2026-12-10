import configPromise from '@payload-config'
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CircleDot,
  FolderKanban,
  Network,
  NotebookPen,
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
import { buildReport, dayStart, type ReportTask } from '@/lib/report'
import { cn } from '@/utilities/cn'

import { CreateProject } from '@/components/shell/CreateDialogs'
import { Card, EmptyState } from '@/components/shell/Page'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { localizeDigits } from '@/lib/i18n/digits'

import { NameForm } from './NameForm'
import { tasksHref } from '@/lib/taskFilters'
import { getProjectStats } from '@/lib/workspace'

import { PinnedFirst } from './PinnedFirst'
import { ProjectCard } from './ProjectCard'
import { pageContext } from './session'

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

export default async function Dashboard() {
  const { locale, t, user, workspace } = await pageContext()
  const recent = workspace.projects.slice(0, 4)
  const payload = await getPayload({ config: configPromise })
  const now = Date.now()
  const projectIds = workspace.projects.map((p) => p.id)
  const [projectStats, mindmaps, tasks] = await Promise.all([
    getProjectStats(user, recent.map((p) => p.id)),
    payload.count({ collection: 'mindmaps', overrideAccess: false, user }),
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
  const longDay = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', timeZone: 'Asia/Tehran', weekday: 'long' })
  const projectById = new Map(workspace.projects.map((p) => [p.id, p]))
  // The sign follows the locale («٪» or «%»).
  const percent = new Intl.NumberFormat(tag, { maximumFractionDigits: 0, style: 'percent' })

  // Share of my week's work that is finished: done this week against what is still open.
  const rate = report.done + report.open ? Math.round((report.done / (report.done + report.open)) * 100) : 0
  const change = report.done - report.donePrevious
  const peak = Math.max(1, ...report.bins.map((b) => b.done))
  const focus = report.urgent.slice(0, 5)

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
      href: '/projects',
      icon: FolderKanban,
      label: t('dash.stat.projects'),
      tone: 'from-indigo-500/15 text-indigo-600 dark:text-indigo-400',
      value: num(workspace.counts.projects),
    },
    {
      href: '/notes',
      icon: NotebookPen,
      label: t('dash.stat.notes'),
      tone: 'from-orange-500/15 text-orange-600 dark:text-orange-400',
      value: num(workspace.counts.notes),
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
            <li className="flex min-h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-semibold ring-1 ring-white/15 backdrop-blur">
              <CalendarDays aria-hidden className="size-3.5" />
              <time dateTime={new Date(now).toISOString()}>{longDay.format(now)}</time>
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

      <div className="grid gap-4 lg:grid-cols-3">
        {/* My focus: my open tasks that are late or due within a week, nearest first. */}
        <Card className="tb-rise flex min-w-0 flex-col p-5 lg:col-span-2" style={{ animationDelay: '380ms' }}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-bold">
              <span className="grid size-8 place-items-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <Target aria-hidden className="size-4" />
              </span>
              {t('dash.focus.title')}
            </h2>
            <Link
              className="flex min-h-9 items-center gap-1 text-sm text-primary hover:underline"
              href={tasksHref({ assignee: ['me'], due: 'attention' })}
            >
              <span className="text-xs text-muted-foreground">{t('dash.focus.hint')}</span>
              <ArrowLeft aria-hidden className="size-4 ltr:rotate-180" />
            </Link>
          </div>
          {focus.length ? (
            <ul className="-mx-2 flex flex-col">
              {focus.map((task) => {
                const project = projectById.get(Number(relId(task.project)))
                const late = task.due < now
                const isToday = dayStart(task.due) === today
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
                      <span
                        className={cn(
                          'shrink-0 rounded-md px-2 py-0.5 text-xs tabular-nums',
                          late
                            ? 'bg-destructive/10 text-destructive-foreground'
                            : isToday
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-muted',
                        )}
                      >
                        {short.format(task.due)}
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

        {/* My week: what I finished, how that compares, and a bar per day. */}
        <Card className="tb-rise flex min-w-0 flex-col p-5" style={{ animationDelay: '430ms' }}>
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

      <section className="tb-rise" style={{ animationDelay: '480ms' }}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{t('dash.recentProjects')}</h2>
          <Link
            className="flex min-h-9 items-center gap-1 text-sm text-primary hover:underline"
            href="/projects"
          >
            {t('dash.viewAll')}
            <ArrowLeft aria-hidden className="size-4 ltr:rotate-180" />
          </Link>
        </div>
        {workspace.projects.length ? (
          <PinnedFirst
            className="tb-stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            items={recent.map((project) => ({
              id: project.id,
              node: <ProjectCard people={workspace.teammates} project={project} stats={projectStats.get(project.id)} />,
              pinned: project.pinned,
            }))}
          />
        ) : (
          <EmptyState icon={FolderKanban} text={t('dash.noProjects')} />
        )}
      </section>
    </div>
  )
}
