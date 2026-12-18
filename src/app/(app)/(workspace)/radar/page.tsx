import configPromise from '@payload-config'
import {
  Activity as ActivityIcon,
  AlertTriangle,
  Building2,
  CheckCircle2,
  CircleDot,
  FolderKanban,
  ListPlus,
  MessageSquare,
  Pencil,
  Plus,
  Stamp,
  Timer,
  Trash2,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload, type Where } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { type Priority, PRIORITIES, PRIORITY_LABEL } from '@/components/board/priority'
import { STATUS_LABEL, STATUSES, type TaskStatus } from '@/components/board/status'
import { Avatar } from '@/components/shell/Avatar'
import { Card, EmptyState, PageHeader } from '@/components/shell/Page'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { asRange, buildReport, RANGES, type ReportTask } from '@/lib/report'
import { type Filters, tasksHref } from '@/lib/taskFilters'
import { ScrollTabs } from '@/components/ui/scroll-tabs'
import { cn } from '@/utilities/cn'

import { pageContext } from '../session'
import { Donut, OTHER_COLOR, SLICE_COLORS } from './Donut'
import { Throughput } from './Throughput'

export const metadata: Metadata = { title: 'Radar' }

const ENTITY_ICON: Record<string, LucideIcon> = {
  comment: MessageSquare,
  project: FolderKanban,
  task: ListPlus,
}

const ACTION_ICON: Record<string, { icon: LucideIcon; tone: string }> = {
  create: { icon: Plus, tone: 'bg-muted text-muted-foreground' },
  delete: { icon: Trash2, tone: 'bg-muted text-destructive-foreground' },
  update: { icon: Pencil, tone: 'bg-muted text-muted-foreground' },
}

/** Status shares in the dashboard's monochrome scale; done is the strongest. */
const STATUS_TONE: Record<TaskStatus, string> = {
  doing: 'color-mix(in oklab, var(--foreground) 55%, transparent)',
  done: 'var(--primary)',
  todo: 'color-mix(in oklab, var(--foreground) 25%, transparent)',
}

/** Priority bars in the dashboard's monochrome scale: the more pressing, the stronger. */
const PRIORITY_BAR: Record<Priority, string> = {
  high: 'bg-foreground/60',
  low: 'bg-foreground/20',
  medium: 'bg-foreground/40',
  urgent: 'bg-primary',
}

const Widget: React.FC<{ children: React.ReactNode; className?: string; hint?: string; title: string }> = ({
  children,
  className,
  hint,
  title,
}) => (
  <Card className={cn('tb-rise flex min-w-0 flex-col p-5 sm:p-6', className)}>
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
    {children}
  </Card>
)

const CellLink: React.FC<{ children: React.ReactNode; href: string }> = ({ children, href }) => (
  <Link className="-mx-2 inline-block min-w-8 rounded-lg px-2 py-0.5 hover:bg-accent hover:text-primary" href={href}>
    {children}
  </Link>
)

const Nothing: React.FC<{ text: string }> = ({ text }) => (
  <p className="my-auto py-6 text-center text-sm text-muted-foreground">{text}</p>
)

type OwnKey =
  | 'activity'
  | 'mix'
  | 'priority'
  | 'projects'
  | 'share'
  | 'shareNone'
  | 'throughput'
  | 'urgent'
  | `kpi.${'approval' | 'cycle' | 'done' | 'open' | 'overdue'}`
  | `year.${'created' | 'done'}`

const TABS = [
  { icon: UserRound, key: 'me' },
  { icon: Building2, key: 'workspace' },
] as const

/**
 * Radar: reports over the projects the viewer can read. «me» is the viewer's own work, «workspace»
 * is about the projects and the team.
 */
export default async function RadarPage({ searchParams }: { searchParams: Promise<{ days?: string; tab?: string }> }) {
  const { locale, t, user, workspace } = await pageContext()
  const params = await searchParams
  const days = asRange(params.days)
  const tab = params.tab === 'workspace' ? 'workspace' : 'me'
  const mine = tab === 'me'
  const payload = await getPayload({ config: configPromise })
  const asUser = { overrideAccess: false, user } as const
  const now = Date.now()

  const projects = workspace.projects
  const scope: Where = { project: { in: projects.length ? projects.map((p) => p.id) : [0] } }
  const [tasks, feed] = await Promise.all([
    payload.find({
      collection: 'tasks',
      ...asUser,
      depth: 0,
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
      where: scope,
    }),
    payload.find({ collection: 'activities', ...asUser, depth: 1, limit: 10, sort: '-createdAt', where: mine ? { and: [scope, { actor: { equals: user.id } }] } : scope }),
  ])
  const report = buildReport(tasks.docs as ReportTask[], {
    calendar: locale === 'fa' ? 'persian' : 'gregory',
    days,
    me: user.id,
    mine,
    now,
  })

  const tag = locale === 'fa' ? 'fa-IR' : 'en-US'
  const num = (value: number) => formatNumber(value, locale)
  const date = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, { timeZone: 'Asia/Tehran', ...options })
  const when = date({ day: 'numeric', hour: '2-digit', minute: '2-digit', month: 'short' })
  const short = date({ day: 'numeric', month: 'short' })
  const dayOnly = date({ day: 'numeric' })
  const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)
  // The sign follows the locale («٪» or «%»).
  const asPercent = new Intl.NumberFormat(tag, { maximumFractionDigits: 0, style: 'percent' })

  const people = new Map(workspace.teammates.map((p) => [p.id, p]))
  const personName = (id: null | number) => {
    const p = id === null ? undefined : people.get(id)
    return p ? p.name || p.mobile.replace(/^\+98/, '0') : t('radar.unassigned')
  }
  const projectById = new Map(projects.map((p) => [p.id, p]))

  const cycle = (ms: null | number) => {
    if (ms === null) return '—'
    const hours = ms / 3_600_000
    return hours < 24
      ? t('radar.hours', { n: num(Math.max(1, Math.round(hours))) })
      : t('radar.days', { n: num(Math.round(hours / 24)) })
  }
  const change = report.done - report.donePrevious
  // Titles say whose numbers they are: the viewer's or the team's.
  const own = (key: OwnKey) => t(`radar.${tab}.${key}`)

  // Every number links to the task list filtered to the cards it counts.
  const open = (filters: Partial<Filters> = {}) => tasksHref({ ...(mine ? { assignee: ['me'] } : {}), ...filters })
  const finished = (filters: Partial<Filters> = {}) =>
    tasksHref({ ...(mine ? { assignee: ['mine'] } : {}), done: days, status: ['done'], ...filters })

  const stats = [
    { hint: t('radar.kpi.openHint', { n: num(report.created) }), empty: !report.open, href: open(), label: own('kpi.open'), value: num(report.open) },
    { hint: t('radar.kpi.overdueHint', { n: num(percent(report.overdue, report.open)) }), empty: !report.overdue, href: open({ due: 'overdue' }), label: own('kpi.overdue'), late: true, value: num(report.overdue) },
    {
      hint: change === 0 ? t('radar.kpi.same') : t(change > 0 ? 'radar.kpi.more' : 'radar.kpi.less', { n: num(Math.abs(change)) }),
      empty: !report.done,
      href: finished(),
      label: own('kpi.done'),
      value: num(report.done),
    },
    { hint: t(mine ? 'radar.kpi.approvalHint' : 'radar.kpi.pendingHint'), href: tasksHref({ approval: mine ? 'mine' : 'pending', status: ['done'] }), empty: !report.awaiting, label: own('kpi.approval'), value: num(report.awaiting) },
    { hint: t('radar.kpi.cycleHint'), href: undefined, label: own('kpi.cycle'), value: cycle(report.cycle) },
  ]

  const statusTotal = STATUSES.reduce((sum, s) => sum + report.status[s], 0)
  const priorityPeak = Math.max(1, ...PRIORITIES.map((p) => report.priority[p]))
  const loadPeak = Math.max(1, ...report.loads.map((l) => l.open))
  const rangeHint = t('radar.lastDays', { n: num(days) })

  // What is still to do, by project: a snapshot, whatever the range.
  const shares = [...report.health]
    .flatMap(([id, row]): [number, number][] => (row.open ? [[id, row.open]] : []))
    .sort((a, b) => b[1] - a[1])
  const top = shares.slice(0, SLICE_COLORS.length)
  const rest = shares.slice(SLICE_COLORS.length).reduce((sum, [, count]) => sum + count, 0)
  const slices = [
    ...top.map(([id, count], i) => ({ color: SLICE_COLORS[i]!, count, href: open({ project: [String(id)] }), label: projectById.get(id)?.name ?? '' })),
    ...(rest ? [{ color: OTHER_COLOR, count: rest, label: t('radar.other') }] : []),
  ].map((s) => ({ ...s, percent: asPercent.format(percent(s.count, report.open) / 100), shown: num(s.count) }))

  const month = date({ month: 'long' })
  const monthYear = date({ month: 'long', year: 'numeric' })
  const yearly = (['created', 'done'] as const).map((key) => ({
    columns: report.months.map((m) => ({
      created: m.created,
      done: m.done,
      label: month.format(m.from),
      title: monthYear.format(m.from),
    })),
    key,
    last: key === 'created' ? report.lastCreated : report.lastDone,
    total: key === 'created' ? report.totalCreated : report.totalDone,
    year: report.months.reduce((sum, m) => sum + m[key], 0),
  }))
  const href = (next: { days?: number; tab?: string }) =>
    `/radar?tab=${next.tab ?? tab}&days=${next.days ?? days}`
  // The workspace lists every project; «me» only those with something of mine.
  const rows = projects
    .filter((p) => !mine || report.health.has(p.id))
    .sort((a, b) => (report.health.get(b.id)?.overdue ?? 0) - (report.health.get(a.id)?.overdue ?? 0))

  return (
    <>
      <PageHeader
        actions={
          <nav aria-label={t('radar.range')} className="flex rounded-full border bg-card p-1 text-sm max-sm:w-full">
            {RANGES.map((r) => (
              <Link
                aria-current={r === days ? 'page' : undefined}
                className="rounded-full px-4 py-1.5 text-center text-muted-foreground aria-[current=page]:bg-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary-foreground max-sm:flex-1"
                href={href({ days: r })}
                key={r}
                scroll={false}
              >
                {t('radar.daysShort', { n: num(r) })}
              </Link>
            ))}
          </nav>
        }
        // Phones: no title/subtitle; the range switch sits on the page's top padding (pt-6).
        compactOnPhone
        subtitle={t(mine ? 'radar.subtitle.me' : 'radar.subtitle')}
        title={t('nav.radar')}
      />

      <nav aria-label={t('nav.radar')} className="tb-rise -mt-4 mb-5 border-b">
        <ScrollTabs className="flex gap-6">
        {TABS.map(({ icon: Icon, key }) => (
          <Link
            aria-current={key === tab ? 'page' : undefined}
            className="-mb-px flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground"
            href={href({ tab: key })}
            key={key}
            scroll={false}
          >
            <Icon aria-hidden className="size-4" />
            {t(`radar.tab.${key}`)}
          </Link>
        ))}
        </ScrollTabs>
      </nav>

      {!projects.length ? (
        <EmptyState icon={FolderKanban} text={t('radar.noActivity')} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-6">
          <ul className="col-span-full grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {stats.map(({ empty, hint, href, label, late, value }: { empty?: boolean; hint: string; href?: string; label: string; late?: boolean; value: string }, i) => {
              const card = (
                <>
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm text-muted-foreground">{label}</span>
                  </span>
                  <span className={cn('text-[1.75rem] leading-9 font-medium tabular-nums', empty ? 'text-muted-foreground' : late && 'text-destructive-foreground')}>{value}</span>
                  <span className="text-xs text-muted-foreground">{hint}</span>
                </>
              )
              const box = 'flex h-full flex-col gap-2 rounded-2xl border bg-card p-4'
              return (
                <li className="tb-rise max-md:last:col-span-2" key={label} style={{ animationDelay: `${i * 40}ms` }}>
                  {href ? (
                    <Link className={cn(box, 'transition-colors hover:border-foreground/20')} href={href}>
                      {card}
                    </Link>
                  ) : (
                    <div className={box}>{card}</div>
                  )}
                </li>
              )
            })}
          </ul>

          <Widget className="lg:col-span-4" hint={days === 7 ? t('radar.thisWeek') : rangeHint} title={own('throughput')}>
            <Throughput
              separator={locale === 'fa' ? '، ' : ', '}
              columns={report.bins.map((b) => ({
                created: b.created,
                done: b.done,
                label: days === 7 ? date({ weekday: 'short' }).format(b.from) : days === 30 ? dayOnly.format(b.from) : short.format(b.from),
                title: b.to - b.from > 86_400_000 ? `${short.format(b.from)} – ${short.format(b.to - 1)}` : short.format(b.from),
              }))}
              labels={{ created: t('radar.created'), done: t('radar.finished'), table: own('throughput') }}
              locale={tag}
            />
          </Widget>

          <Widget className="lg:col-span-2" title={own('mix')}>
            {statusTotal ? (
              <>
                <div aria-hidden className="tb-grow-x flex h-3 gap-[2px] overflow-hidden rounded-full">
                  {STATUSES.filter((s) => report.status[s]).map((s) => (
                    <span key={s} style={{ background: STATUS_TONE[s], flexGrow: report.status[s] }} title={`${t(STATUS_LABEL[s])}: ${num(report.status[s])}`} />
                  ))}
                </div>
                <ul className="mt-3 flex flex-col gap-1.5 text-sm">
                  {STATUSES.map((s) => (
                    <li key={s}>
                      <Link
                        className="-mx-1.5 flex items-center gap-2 rounded-lg px-1.5 hover:bg-accent"
                        href={open({ stage: [s], status: s === 'done' ? [] : ['open'] })}
                      >
                      <span aria-hidden className="size-2.5 rounded-full" style={{ background: STATUS_TONE[s] }} />
                      <span className="flex-1">{t(STATUS_LABEL[s])}</span>
                      <span className="font-semibold tabular-nums">{num(report.status[s])}</span>
                      <span className="w-10 text-end text-xs text-muted-foreground tabular-nums">{asPercent.format(percent(report.status[s], statusTotal) / 100)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <h3 className="mt-5 mb-2 border-t pt-4 text-sm font-semibold">{own('priority')}</h3>
                <ul className="flex flex-col gap-2 text-sm">
                  {PRIORITIES.map((p) => (
                    <li key={p} title={`${t(PRIORITY_LABEL[p])}: ${num(report.priority[p])}`}>
                      <Link
                        className="-mx-1.5 flex items-center gap-3 rounded-lg px-1.5 hover:bg-accent"
                        href={open({ priority: [p] })}
                      >
                      <span className="w-14 shrink-0">{t(PRIORITY_LABEL[p])}</span>
                      <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <span className={cn('tb-grow-x block h-full rounded-full', PRIORITY_BAR[p])} style={{ width: `${(report.priority[p] / priorityPeak) * 100}%` }} />
                      </span>
                      <span className="w-7 text-end font-semibold tabular-nums">{num(report.priority[p])}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Nothing text={t('radar.empty')} />
            )}
          </Widget>

          <Widget className={mine ? 'lg:col-span-3' : 'lg:col-span-2'} title={own('share')}>
            {slices.length ? (
              <Donut slices={slices} total={num(report.open)} unit={t('radar.col.open')} />
            ) : (
              <Nothing text={own('shareNone')} />
            )}
          </Widget>

          <Widget className={mine ? 'lg:col-span-3' : 'lg:col-span-4'} hint={t('radar.urgentHint')} title={own('urgent')}>
            {report.urgent.length ? (
              <ul className="-mx-2 flex flex-col">
                {report.urgent.slice(0, 7).map((task) => {
                  const project = projectById.get(Number(relId(task.project)))
                  const late = task.due < now
                  return (
                    <li key={task.id}>
                      <Link className="flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-muted" href={`/projects/${project?.id}?card=${task.id}`}>
                        <span aria-hidden className="size-2 shrink-0 rounded-full bg-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{task.title}</span>
                          <span className="block truncate text-xs text-muted-foreground">{project?.name}</span>
                        </span>
                        <span className="flex shrink-0 -space-x-1.5">
                          {(task.assignees ?? []).slice(0, 2).map((a) => {
                            const id = Number(relId(a))
                            return <Avatar className="size-6 ring-2 ring-card" id={id} key={id} name={personName(id)} src={people.get(id)?.avatarUrl} />
                          })}
                        </span>
                        <span className={cn('shrink-0 text-sm tabular-nums', late && 'text-destructive-foreground')}>
                          {short.format(task.due)}
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <Nothing text={t('radar.urgentNone')} />
            )}
            {report.urgent.length > 7 && (
              <Link className="mt-2 text-sm text-primary hover:underline" href={open({ due: 'attention' })}>
                {t('radar.more', { n: num(report.urgent.length - 7) })}
              </Link>
            )}
          </Widget>

          {yearly.map(({ columns, key, last, total, year }) => (
            <Widget className="col-span-full xl:col-span-3" key={key} title={own(`year.${key}`)}>
              <Throughput
                separator={locale === 'fa' ? '، ' : ', '}
                columns={columns}
                labels={{ created: t('radar.created'), done: t('radar.finished'), table: own(`year.${key}`) }}
                locale={tag}
                series={[key]}
              />
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t pt-4 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">{t('radar.year.last12')}</dt>
                  <dd className="text-xl font-semibold">{num(year)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{t('radar.year.all')}</dt>
                  <dd className="text-xl font-semibold">{num(total)}</dd>
                </div>
              </dl>
              {last && (
                <div className="mt-3 flex items-center gap-3 rounded-2xl bg-muted/50 p-3 text-sm">
                  <Avatar className="size-8" id={last.by ?? 0} name={personName(last.by)} src={last.by === null ? null : people.get(last.by)?.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{last.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t(`radar.year.last.${key}`, { name: personName(last.by) })} · {when.format(last.at)}
                    </span>
                  </span>
                </div>
              )}
            </Widget>
          ))}

          {!mine && (
            <Widget className="col-span-full" hint={rangeHint} title={t('radar.load')}>
              {report.loads.length ? (
                <ul className="grid grid-cols-[minmax(0,1fr)] max-h-96 gap-x-5 gap-y-1 overflow-x-hidden overflow-y-auto md:grid-cols-2">
                  {report.loads.map((l) => (
                    <li className="min-w-0" key={l.id ?? 'none'}>
                    <Link
                      className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-accent"
                      href={tasksHref({ assignee: [l.id === null ? 'none' : String(l.id)] })}
                    >
                      <Avatar className="size-8" id={l.id ?? 0} name={personName(l.id)} src={l.id === null ? null : people.get(l.id)?.avatarUrl} />
                      <span className="min-w-0 flex-1">
                        <span className="mb-1 flex justify-between gap-2 text-sm">
                          <span className="truncate font-medium">{personName(l.id)}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {t('radar.load.open', { n: num(l.open) })}
                            {l.overdue > 0 && <span className="text-destructive-foreground"> · {t('radar.load.late', { n: num(l.overdue) })}</span>}
                            {' · '}
                            {t('radar.load.done', { n: num(l.done) })}
                          </span>
                        </span>
                        <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted">
                        <span className="tb-grow-x flex h-full gap-[2px]">
                          <span className="rounded-full bg-destructive" style={{ width: `${(l.overdue / loadPeak) * 100}%` }} />
                          <span className="rounded-full bg-primary" style={{ width: `${((l.open - l.overdue) / loadPeak) * 100}%` }} />
                        </span>
                        </span>
                      </span>
                      </Link>
                  </li>
                  ))}
                </ul>
              ) : (
                <Nothing text={t('radar.empty')} />
              )}
            </Widget>
          )}

          <Widget className="col-span-full" hint={rangeHint} title={own('projects')}>
            <div className="-mx-5 overflow-x-auto sm:-mx-6">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>
                    {(['nav.projects', 'radar.progress', 'radar.col.open', 'radar.col.overdue', 'radar.finished', 'radar.lastChange'] as const)
                      .filter((k) => !mine || k !== 'radar.progress')
                      .map((k) => (
                      <th className="px-3 py-2 text-start font-medium first:ps-6" key={k}>
                        {t(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .map((p) => {
                      const row = report.health.get(p.id)
                      const pct = percent(p.progressDone, p.progressTotal)
                      return (
                        <tr className="border-b last:border-0 hover:bg-muted/40" key={p.id}>
                          <td className="py-2.5 ps-6 pe-3">
                            <Link className="flex items-center gap-2 font-medium hover:text-primary" href={`/projects/${p.id}`}>
                              <ProjectAvatar className="size-7 rounded-lg text-[0.6rem]" color={p.color} name={p.name} src={p.avatarUrl} />
                              <span className="max-w-56 truncate">{p.name}</span>
                            </Link>
                          </td>
                          {!mine && (
                          <td className="px-3">
                            <span className="flex items-center gap-2">
                              <span aria-hidden className="h-2 w-28 overflow-hidden rounded-full bg-muted">
                                <span className="tb-grow-x block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                              </span>
                              <span className="text-xs tabular-nums">{asPercent.format(pct / 100)}</span>
                            </span>
                          </td>
                          )}
                          <td className="px-3 tabular-nums">
                            <CellLink href={open({ project: [String(p.id)] })}>{num(row?.open ?? 0)}</CellLink>
                          </td>
                          <td className={cn('px-3 tabular-nums', row?.overdue ? 'font-semibold text-destructive-foreground' : 'text-muted-foreground')}>
                            <CellLink href={open({ due: 'overdue', project: [String(p.id)] })}>{num(row?.overdue ?? 0)}</CellLink>
                          </td>
                          <td className="px-3 tabular-nums">
                            <CellLink href={finished({ project: [String(p.id)] })}>{num(row?.done ?? 0)}</CellLink>
                          </td>
                          <td className="px-3 text-xs whitespace-nowrap text-muted-foreground">{row?.lastAt ? when.format(row.lastAt) : '—'}</td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          </Widget>

          <Widget className="col-span-full" title={own('activity')}>
            {feed.docs.length ? (
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-8 md:grid-cols-2">
                {feed.docs.map((a) => {
                  const action = ACTION_ICON[a.action] ?? ACTION_ICON.update!
                  const EntityIcon = ENTITY_ICON[a.entityType] ?? ListPlus
                  const project = typeof a.project === 'object' ? a.project : null
                  const actor = typeof a.actor === 'object' ? a.actor : null
                  const title =
                    a.entityType === 'project'
                      ? project?.name
                      : a.entityType === 'task'
                        ? tasks.docs.find((d) => String(d.id) === String(a.entityId))?.title
                        : undefined
                  return (
                    <li className="flex min-w-0 items-center gap-3 py-2.5" key={a.id}>
                      <span className={cn('grid size-8 shrink-0 place-items-center rounded-xl', action.tone)}>
                        <action.icon aria-hidden className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm">
                          <span className="font-semibold">{t(`act.${a.action}` as MessageKey)}</span>
                          <EntityIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="text-muted-foreground">{t(`entity.${a.entityType}` as MessageKey)}</span>
                          {title && <span className="truncate font-medium">«{title}»</span>}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {project && a.entityType !== 'project' ? `${project.name} · ` : ''}
                          {when.format(new Date(a.createdAt))}
                        </p>
                      </div>
                      {actor && <Avatar className="size-7" id={relId(actor) ?? 0} name={actor.name ?? null} />}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <EmptyState icon={ActivityIcon} text={t('radar.noActivity')} />
            )}
          </Widget>
        </div>
      )}
    </>
  )
}
