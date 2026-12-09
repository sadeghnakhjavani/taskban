import { ArrowLeft, FolderKanban, ListChecks, NotebookPen, Sparkles, Users } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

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
  const recent = workspace.projects.slice(0, 6)
  const projectStats = await getProjectStats(user, recent.map((p) => p.id))
  const firstName = user.name?.split(' ')[0]

  const stats = [
    {
      href: '/projects',
      icon: FolderKanban,
      label: t('dash.stat.projects'),
      tone: 'from-sky-500/15 text-sky-600 dark:text-sky-400',
      value: workspace.counts.projects,
    },
    {
      // The count is of my open tasks, so the list opens on those.
      href: tasksHref({ assignee: ['me'] }),
      icon: ListChecks,
      label: t('dash.stat.tasks'),
      tone: 'from-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      value: workspace.counts.openTasks,
    },
    {
      href: '/notes',
      icon: NotebookPen,
      label: t('dash.stat.notes'),
      tone: 'from-amber-500/15 text-amber-600 dark:text-amber-400',
      value: workspace.counts.notes,
    },
    {
      href: '/team',
      icon: Users,
      label: t('dash.stat.team'),
      tone: 'from-violet-500/15 text-violet-600 dark:text-violet-400',
      value: workspace.counts.teammates,
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      {/* Hero */}
      <section className="tb-rise relative overflow-hidden rounded-[2rem] bg-indigo-950 px-6 py-8 text-white sm:px-8 sm:py-10">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(60%_90%_at_0%_0%,oklch(55%_0.24_285/.8),transparent),radial-gradient(50%_80%_at_100%_100%,oklch(55%_0.2_250/.55),transparent)]"
        />
        <div
          aria-hidden
          className="absolute -end-10 -top-10 size-48 rounded-full border border-white/10"
        />
        <div
          aria-hidden
          className="absolute -end-4 top-6 size-28 rounded-full border border-white/10"
        />
        <div className="relative">
          <p className="flex items-center gap-2 text-sm text-indigo-200/90">
            {workspace.active.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="" className="h-7 max-w-28 rounded-md bg-white/90 object-contain p-0.5" src={workspace.active.logoUrl} />
            )}
            {workspace.active.name}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">
            {t(greetingKey())}
            {firstName ? `${locale === 'fa' ? '،' : ','} ${firstName}` : ''}
          </h1>
          <p className="mt-2 text-indigo-100/80">{t('dash.subtitle')}</p>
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

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {stats.map(({ href, icon: Icon, label, tone, value }, i) => (
          <li key={href} className="tb-rise" style={{ animationDelay: `${60 + i * 50}ms` }}>
            <Link
              className="group flex h-full flex-col gap-4 rounded-3xl border bg-card p-4 transition-colors hover:border-primary/30 sm:p-5"
              href={href}
            >
              <span
                className={`grid size-10 place-items-center rounded-2xl bg-gradient-to-br to-transparent ${tone}`}
              >
                <Icon aria-hidden className="size-5" />
              </span>
              <span>
                <span className="block text-3xl font-black tabular-nums">
                  {formatNumber(value, locale)}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{label}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <section className="tb-rise" style={{ animationDelay: '260ms' }}>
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
