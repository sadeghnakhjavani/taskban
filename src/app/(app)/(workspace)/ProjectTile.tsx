'use client'

import Link from 'next/link'
import React from 'react'

import { percentOf as pct } from '@/components/shell/ProgressBar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { formatNumber } from '@/lib/i18n/messages'
import type { ProjectStats, WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { PinButton } from './PinButton'

/** A project in one compact tile: avatar, name, progress, my open cards and the pin. */
export const ProjectTile: React.FC<{
  /** More actions (the ⋮ menu), after the pin. */
  menu?: React.ReactNode
  project: WorkspaceProject
  stats?: ProjectStats
}> = ({ menu, project, stats }) => {
  const { locale, t } = useI18n()
  const progress = pct(project.progressDone, project.progressTotal)
  const myOpen = stats ? stats.mine.total - stats.mine.done : 0

  return (
    <article className="group relative isolate flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:border-foreground/20">
      <ProjectAvatar className="size-10 shrink-0 rounded-[10px] text-sm" color={project.color} name={project.name} src={project.avatarUrl} />
      <div className="min-w-0 flex-1">
        {/* The whole tile opens the project; the pin button sits above this link. */}
        <Link
          dir="auto"
          className="block truncate text-sm font-medium [[dir=ltr]_&]:text-left [[dir=rtl]_&]:text-right outline-none after:absolute after:inset-0 after:rounded-2xl"
          href={`/projects/${project.id}`}
          title={project.name}
        >
          {project.name}
        </Link>
        <p className="truncate text-xs text-muted-foreground">
          {!stats?.total
            ? t('card.noTasks')
            : myOpen > 0
              ? t('card.myOpen', { n: myOpen })
              : t('card.doneBadge', { done: stats.done, total: stats.total })}
        </p>
        {!!stats?.total && (
          <div className="mt-2 flex items-center gap-2">
            <div
              aria-label={t('card.progress')}
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={progress}
              className="h-1 flex-1 overflow-hidden rounded-full bg-muted"
              role="progressbar"
            >
              <div className={cn('h-full rounded-full', progress === 100 ? 'bg-success' : 'bg-foreground/55')} style={{ width: `${progress}%` }} />
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatNumber(progress, locale)}
              {locale === 'fa' ? '٪' : '%'}
            </span>
          </div>
        )}
      </div>
      <PinButton pinned={project.pinned} projectId={project.id} />
      {menu}
    </article>
  )
}
