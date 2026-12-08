import configPromise from '@payload-config'
import {
  Activity as ActivityIcon,
  CheckCircle2,
  Columns3,
  FolderKanban,
  ListPlus,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload, type Where } from 'payload'
import React from 'react'

import { isGuest } from '@/access/taskban/freePlan'
import { relId } from '@/access/taskban/roles'
import { Avatar } from '@/components/shell/Avatar'
import { Card, EmptyState, PageHeader } from '@/components/shell/Page'
import { formatNumber, type MessageKey } from '@/lib/i18n/messages'
import { cn } from '@/utilities/cn'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Monitoring' }

const ENTITY_ICON: Record<string, LucideIcon> = {
  comment: MessageSquare,
  list: Columns3,
  project: FolderKanban,
  task: ListPlus,
}

const ACTION_ICON: Record<string, { icon: LucideIcon; tone: string }> = {
  create: { icon: Plus, tone: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  delete: { icon: Trash2, tone: 'bg-rose-500/15 text-rose-600 dark:text-rose-400' },
  update: { icon: Pencil, tone: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
}

/**
 * Progress of the user's projects and an activity feed. Free-plan users see what they did
 * themselves; staff see everyone's activity in the projects they can read.
 */
export default async function MonitoringPage() {
  const { locale, t, user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const asUser = { overrideAccess: false, user } as const
  const mineOnly = isGuest({ ...user, collection: 'users' } as never)
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
  const actorWhere: Where = mineOnly ? { actor: { equals: user.id } } : {}

  const [created, completed, weekly, feed] = await Promise.all([
    payload.count({ collection: 'tasks', ...asUser, where: { createdBy: { equals: user.id } } }),
    payload.count({ collection: 'tasks', ...asUser, where: { completedBy: { equals: user.id } } }),
    payload.count({
      collection: 'activities',
      ...asUser,
      where: { and: [{ actor: { equals: user.id } }, { createdAt: { greater_than: since } }] },
    }),
    payload.find({
      collection: 'activities',
      ...asUser,
      depth: 1,
      limit: 20,
      sort: '-createdAt',
      where: actorWhere,
    }),
  ])

  // Titles of the tasks and columns the feed mentions (one query each).
  const ids = (type: string) => feed.docs.filter((a) => a.entityType === type).map((a) => a.entityId)
  const [tasks, lists] = await Promise.all([
    ids('task').length
      ? payload.find({ collection: 'tasks', ...asUser, depth: 0, limit: 50, select: { title: true }, where: { id: { in: ids('task') } } })
      : null,
    ids('list').length
      ? payload.find({ collection: 'lists', ...asUser, depth: 0, limit: 50, select: { title: true }, where: { id: { in: ids('list') } } })
      : null,
  ])
  const titles = new Map<string, string>()
  for (const doc of tasks?.docs ?? []) titles.set(`task:${doc.id}`, doc.title)
  for (const doc of lists?.docs ?? []) titles.set(`list:${doc.id}`, doc.title)

  const when = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
  })

  const stats = [
    { icon: ListPlus, label: t('monitoring.stat.created'), tone: 'from-sky-500/15 text-sky-600 dark:text-sky-400', value: created.totalDocs },
    { icon: CheckCircle2, label: t('monitoring.stat.done'), tone: 'from-emerald-500/15 text-emerald-600 dark:text-emerald-400', value: completed.totalDocs },
    { icon: ActivityIcon, label: t('monitoring.stat.activity'), tone: 'from-rose-500/15 text-rose-600 dark:text-rose-400', value: weekly.totalDocs },
  ]

  return (
    <>
      <PageHeader subtitle={t('monitoring.subtitle')} title={t('nav.monitoring')} />

      <ul className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
        {stats.map(({ icon: Icon, label, tone, value }, i) => (
          <li key={label} className="tb-rise flex items-center gap-4 rounded-3xl border bg-card p-4 sm:p-5" style={{ animationDelay: `${i * 50}ms` }}>
            <span className={`grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br to-transparent ${tone}`}>
              <Icon aria-hidden className="size-5" />
            </span>
            <span>
              <span className="block text-2xl font-black tabular-nums">{formatNumber(value, locale)}</span>
              <span className="block text-sm text-muted-foreground">{label}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <Card className="tb-rise h-fit p-5 sm:p-6" style={{ animationDelay: '120ms' }}>
          <h2 className="mb-5 font-bold">{t('nav.projects')}</h2>
          {workspace.projects.length ? (
            <ul className="flex flex-col gap-5">
              {[...workspace.projects]
                .sort((a, b) => b.progressTotal - a.progressTotal)
                .map((p) => {
                  const pct = p.progressTotal ? Math.round((p.progressDone / p.progressTotal) * 100) : 0
                  return (
                    <li key={p.id}>
                      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                        <span className="truncate font-medium">{p.name}</span>
                        <span className="shrink-0 text-muted-foreground tabular-nums">
                          {t('projects.progress', { done: p.progressDone, total: p.progressTotal })}
                        </span>
                      </div>
                      <div
                        aria-label={p.name}
                        aria-valuemax={100}
                        aria-valuemin={0}
                        aria-valuenow={pct}
                        className="h-2.5 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 rtl:bg-gradient-to-l"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  )
                })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t('projects.empty')}</p>
          )}
        </Card>

        <section className="tb-rise" style={{ animationDelay: '180ms' }}>
          <h2 className="mb-3 font-bold">{mineOnly ? t('monitoring.mine') : t('monitoring.team')}</h2>
          {feed.docs.length ? (
            <Card className="divide-y overflow-hidden">
              {feed.docs.map((a) => {
                const action = ACTION_ICON[a.action] ?? ACTION_ICON.update!
                const EntityIcon = ENTITY_ICON[a.entityType] ?? ListPlus
                const project = typeof a.project === 'object' ? a.project : null
                const actor = typeof a.actor === 'object' ? a.actor : null
                const title =
                  a.entityType === 'project' ? project?.name : titles.get(`${a.entityType}:${a.entityId}`)
                return (
                  <div key={a.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', action.tone)}>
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
                    {!mineOnly && actor && (
                      <Avatar className="size-7" id={relId(actor) ?? 0} name={actor.name ?? null} />
                    )}
                  </div>
                )
              })}
            </Card>
          ) : (
            <EmptyState icon={ActivityIcon} text={t('monitoring.noActivity')} />
          )}
        </section>
      </div>
    </>
  )
}
