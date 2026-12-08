import { CheckCheck, Clock3 } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { getI18n } from '@/lib/i18n/server'
import { formatNumber } from '@/lib/i18n/messages'
import { timeAgo } from '@/lib/i18n/relative'
import type { ProjectStats, WorkspaceProject } from '@/lib/workspace'
import { percentOf as pct, ProgressBar as Bar } from '@/components/shell/ProgressBar'
import { cn } from '@/utilities/cn'

import { PinButton } from './PinButton'

const EMPTY: ProjectStats = { done: 0, lastDoneAt: null, mine: { done: 0, total: 0 }, total: 0 }

/**
 * A project: colour, members, done/all badge, project progress, the current user's share of the
 * tasks, when the last task was finished, and a personal pin.
 */
export const ProjectCard: React.FC<{ project: WorkspaceProject; stats?: ProjectStats }> = async ({
  project,
  stats = EMPTY,
}) => {
  const { locale, t } = await getI18n()
  const percent = (n: number) => `${formatNumber(n, locale)}${locale === 'fa' ? '٪' : '%'}`
  const color = /^#[0-9a-f]{3,8}$/i.test(project.color ?? '') ? project.color! : 'var(--primary)'
  const progress = pct(project.progressDone, project.progressTotal)
  const mine = pct(stats.mine.done, stats.mine.total)

  return (
    <article
      className={cn(
        'group relative flex flex-col gap-4 rounded-3xl border bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5 motion-reduce:hover:translate-y-0',
        project.pinned && 'border-primary/25 bg-gradient-to-b from-primary/[0.04] to-card',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-2xl text-sm font-black text-white shadow-sm"
          style={{ background: `linear-gradient(135deg, color-mix(in oklch, ${color} 80%, white), ${color})` }}
        >
          {project.name.trim().slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          {/* The whole card opens the project; the pin button sits above this link. */}
          <Link
            className="block font-semibold leading-6 [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-3xl group-hover:text-primary"
            href={`/projects/${project.id}`}
          >
            {project.name}
          </Link>
          <p className="text-xs text-muted-foreground">{t('projects.members', { n: project.members })}</p>
        </div>
        <PinButton pinned={project.pinned} projectId={project.id} />
      </div>

      <div className="flex flex-col gap-3">
        <Bar color={color} label={t('card.progress')} pct={progress} value={percent(progress)} />
        <Bar
          color="linear-gradient(90deg, oklch(62% 0.2 277), oklch(60% 0.22 300))"
          label={t('card.mine')}
          pct={mine}
          thin
          value={stats.mine.total ? t('card.mineCount', { done: stats.mine.done, total: stats.mine.total }) : t('card.noneMine')}
        />
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <p className="flex min-w-0 items-center gap-1.5">
          <Clock3 aria-hidden className="size-3.5" />
          {stats.lastDoneAt ? (
            <>
              {t('card.lastDone')}:
              <time className="font-semibold text-foreground/80 tabular-nums" dateTime={stats.lastDoneAt}>
                {t('card.lastDoneAgo', { time: timeAgo(stats.lastDoneAt, locale) })}
              </time>
            </>
          ) : (
            t('card.neverDone')
          )}
        </p>
        <span
          className={cn(
            'flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums',
            stats.total && stats.done === stats.total
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-muted text-foreground/80',
          )}
          title={t('card.doneBadge', { done: stats.done, total: stats.total })}
        >
          <CheckCheck aria-hidden className="size-3.5" />
          <span className="sr-only">{t('card.doneBadge', { done: stats.done, total: stats.total })}</span>
          <span aria-hidden dir="ltr">
            {formatNumber(stats.done, locale)}/{formatNumber(stats.total, locale)}
          </span>
        </span>
      </div>
    </article>
  )
}
