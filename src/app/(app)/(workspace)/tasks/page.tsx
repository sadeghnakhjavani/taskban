import configPromise from '@payload-config'
import { CalendarClock, ListChecks } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { OpenCardButton } from '@/components/board/CardLauncher'
import { asPriority, PRIORITY_LABEL } from '@/components/board/priority'
import { PriorityBadge } from '@/components/board/PriorityBadge'
import { TaskTick } from '@/components/board/TaskTick'
import { Card, EmptyState, PageHeader } from '@/components/shell/Page'
import { cn } from '@/utilities/cn'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Tasks' }

export default async function TasksPage() {
  const { locale, t, user } = await pageContext()
  const header = <PageHeader subtitle={t('tasks.subtitle')} title={t('nav.tasks')} />

  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'tasks',
    depth: 1,
    limit: 100,
    overrideAccess: false,
    sort: 'dueDate',
    user,
    where: { and: [{ assignees: { in: [user.id] } }, { completed: { not_equals: true } }] },
  })
  const date = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
    day: 'numeric',
    month: 'short',
  })

  return (
    <>
      {header}
      {docs.length ? (
        <Card className="tb-rise divide-y overflow-hidden">
          {docs.map((task) => {
            const project = typeof task.project === 'object' ? task.project : null
            const overdue = task.dueDate && new Date(task.dueDate) < new Date()
            return (
              <div
                key={task.id}
                className="flex items-center ps-3 transition-colors hover:bg-muted/50"
              >
                {/* This list holds the user's own cards, so they may always tick them. */}
                <TaskTick canTick completed={Boolean(task.completed)} taskId={task.id} />
                <OpenCardButton
                  className="flex min-h-16 min-w-0 flex-1 items-center gap-4 py-3 ps-2 pe-5"
                  taskId={task.id}
                >
                  <span className="block min-w-0 flex-1">
                    <span className="block truncate font-medium">{task.title}</span>
                    {project && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {project.name}
                      </span>
                    )}
                  </span>
                  <PriorityBadge
                    label={t(PRIORITY_LABEL[asPriority(task.priority)])}
                    priority={asPriority(task.priority)}
                    title={t('ptasks.priority')}
                  />
                  {task.dueDate && (
                    <span
                      className={cn(
                        'flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
                        overdue
                          ? 'bg-destructive/10 text-destructive'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      <CalendarClock aria-hidden className="size-3.5" />
                      <span className="sr-only">{t('tasks.due')}</span>
                      {date.format(new Date(task.dueDate))}
                    </span>
                  )}
                </OpenCardButton>
              </div>
            )
          })}
        </Card>
      ) : (
        <EmptyState icon={ListChecks} text={t('tasks.empty')} />
      )}
    </>
  )
}
