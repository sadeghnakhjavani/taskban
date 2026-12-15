'use client'

import { ArrowLeft, Check, CheckCheck, CircleDashed, Clock3, ListTodo } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { percentOf as pct } from '@/components/shell/ProgressBar'
import { ProjectAvatar, projectColor } from '@/components/shell/ProjectAvatar'
import { useDragHandle } from '@/components/shell/SortablePins'
import { formatNumber } from '@/lib/i18n/messages'
import { timeAgo } from '@/lib/i18n/relative'
import type { ProjectStats, Teammate, WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { PinButton } from './PinButton'

const EMPTY: ProjectStats = { done: 0, lastDoneAt: null, mine: { done: 0, total: 0 }, total: 0 }
const MAX_FACES = 4

/** Ring chart for the project's progress, with the percentage in the middle. */
const Ring: React.FC<{ color: string; label: string; text: string; value: number }> = ({ color, label, text, value }) => (
  <div
    aria-label={label}
    aria-valuemax={100}
    aria-valuemin={0}
    aria-valuenow={value}
    className="relative size-16 shrink-0"
    role="progressbar"
  >
    <svg aria-hidden className="size-full -rotate-90" viewBox="0 0 64 64">
      <circle cx="32" cy="32" fill="none" r="28" strokeWidth="6" style={{ stroke: `color-mix(in oklch, ${color} 18%, transparent)` }} />
      {value > 0 && (
        <circle
          cx="32"
          cy="32"
          fill="none"
          pathLength={100}
          r="28"
          strokeDasharray={`${value} 100`}
          strokeLinecap="round"
          strokeWidth="6"
          style={{ stroke: color }}
        />
      )}
    </svg>
    <span aria-hidden className="absolute inset-0 grid place-items-center text-sm font-extrabold">
      {text}
    </span>
  </div>
)

/**
 * A project: colour, members, progress ring with the done/all task count, the current user's open
 * tasks, when the last task was finished, and a personal pin.
 */
export const ProjectCard: React.FC<{
  /** A grip to drag a pinned card by (see `SortablePins`). */
  /** Extra actions (a ⋮ menu), after the pin. */
  menu?: React.ReactNode
  people: Teammate[]
  project: WorkspaceProject
  stats?: ProjectStats
}> = ({ menu, people, project, stats = EMPTY }) => {
  // Set when the card sits in a sortable list (pinned projects).
  const dragHandle = useDragHandle()
  const { locale, t } = useI18n()
  const color = projectColor(project.color)
  const progress = pct(project.progressDone, project.progressTotal)
  const complete = stats.total > 0 && stats.done === stats.total
  const myOpen = stats.mine.total - stats.mine.done
  const faces = people.filter((p) => project.memberIds.includes(p.id)).slice(0, MAX_FACES)
  const more = project.members - faces.length

  return (
    <article
      className={cn(
        'group relative isolate flex flex-col gap-4 overflow-hidden rounded-3xl border bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/5 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring motion-reduce:transition-colors motion-reduce:hover:translate-y-0 dark:hover:shadow-black/30',
        project.pinned ? 'border-primary/35' : 'hover:border-foreground/15',
      )}
    >
      {/* A soft wash of the project's colour from the starting corner. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -start-16 -top-20 -z-10 size-52 rounded-full opacity-[0.14] blur-3xl transition-opacity duration-300 group-hover:opacity-25"
        style={{ background: color }}
      />

      <div className="flex items-center gap-3">
        <ProjectAvatar className="size-12 shrink-0 rounded-2xl text-base shadow-sm" color={project.color} name={project.name} src={project.avatarUrl} />
        {/* The whole card opens the project; the pin button and grip sit above this link. */}
        <Link
          className="min-w-0 flex-1 line-clamp-2 font-bold leading-6 [overflow-wrap:anywhere] outline-none after:absolute after:inset-0 after:rounded-3xl"
          href={`/projects/${project.id}`}
          title={project.name}
        >
          {project.name}
        </Link>
        {dragHandle}
        <PinButton pinned={project.pinned} projectId={project.id} />
        {menu}
      </div>

      <div className="flex items-center gap-2">
        {faces.length > 0 && (
          <span aria-hidden className="flex [&>*+*]:-ms-1">
            {faces.map((p) => (
              <Avatar className="size-6 rounded-full ring-2 ring-card" id={p.id} key={p.id} name={p.name} src={p.avatarUrl} />
            ))}
          </span>
        )}
        <span className="text-xs text-muted-foreground">
          {faces.length > 0 && more > 0 ? (
            <span className="font-semibold tabular-nums" dir="ltr">
              +{formatNumber(more, locale)}
            </span>
          ) : (
            t('projects.members', { n: project.members })
          )}
        </span>
      </div>

      {stats.total ? (
        <div className="flex items-center gap-4">
          <Ring
            color={complete ? 'var(--success)' : color}
            label={t('card.progress')}
            text={`${formatNumber(progress, locale)}${locale === 'fa' ? '٪' : '%'}`}
            value={progress}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t(complete ? 'card.allDone' : 'card.progress')}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('card.doneBadge', { done: stats.done, total: stats.total })}
            </p>
          </div>
        </div>
      ) : (
        <p className="flex min-h-16 items-center justify-center gap-2 rounded-2xl border border-dashed text-sm text-muted-foreground">
          <CircleDashed aria-hidden className="size-4" />
          {t('card.noTasks')}
        </p>
      )}

      {stats.total > 0 && (
        <p
          className={cn(
            'flex items-center gap-2 rounded-2xl px-3 py-2.5 text-xs font-semibold',
            myOpen > 0
              ? 'bg-primary/10 text-foreground'
              : stats.mine.total
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'bg-muted/60 font-medium text-muted-foreground',
          )}
        >
          {myOpen > 0 ? (
            <ListTodo aria-hidden className="size-4 shrink-0 text-primary" />
          ) : (
            stats.mine.total > 0 && <Check aria-hidden className="size-4 shrink-0" />
          )}
          {myOpen > 0 ? (
            // Above the card's own link, which covers everything.
            <Link
              className="relative z-10 after:absolute after:-inset-2 hover:text-primary hover:underline"
              href={`/projects/${project.id}/tasks?assignee=me`}
            >
              {t('card.myOpen', { n: myOpen })}
            </Link>
          ) : (
            t(stats.mine.total ? 'card.myDone' : 'card.noneMine')
          )}
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <p className="flex min-w-0 items-center gap-1.5">
          {complete ? <CheckCheck aria-hidden className="size-3.5" /> : <Clock3 aria-hidden className="size-3.5" />}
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
        <ArrowLeft
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground/60 transition-all duration-200 group-hover:-translate-x-1 group-hover:text-foreground ltr:rotate-180 ltr:group-hover:translate-x-1"
        />
      </div>
    </article>
  )
}
