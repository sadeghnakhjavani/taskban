'use client'

import Link from 'next/link'
import React from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { useDragHandle } from '@/components/shell/SortablePins'
import { timeAgo } from '@/lib/i18n/relative'
import type { Teammate, WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'

import { PinButton } from './PinButton'
import { MineMark, TaskBar } from './projects/TaskBar'

const MAX_FACES = 3

/** A project as one row of the phone list: name, task bar, counts, last completion and members. */
export const ProjectTile: React.FC<{
  /** More actions (the ⋮ menu), after the pin. */
  menu?: React.ReactNode
  people: Teammate[]
  project: WorkspaceProject & {
    done: number
    lastDoneAt: null | string
    myOpen: number
    total: number
  }
}> = ({ menu, people, project }) => {
  // Set when the row sits in a sortable list (pinned projects).
  const dragHandle = useDragHandle()
  const { locale, t } = useI18n()
  const { done, lastDoneAt, myOpen, total } = project
  const faces = people.filter((p) => project.memberIds.includes(p.id)).slice(0, MAX_FACES)

  return (
    <article className="relative isolate flex flex-col gap-3 rounded-2xl border bg-card p-4 transition-colors hover:border-foreground/20">
      <div className="flex items-center gap-3">
        <ProjectAvatar className="size-10 shrink-0 rounded-[10px] text-sm" name={project.name} src={project.avatarUrl} />
        {/* The whole row opens the project; the buttons and links sit above this link. */}
        <Link
          className="min-w-0 flex-1 text-sm font-medium leading-6 outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          href={`/projects/${project.id}`}
          title={project.name}
        >
          <bdi className="line-clamp-2 [overflow-wrap:anywhere]">{project.name}</bdi>
        </Link>
        <div className="-me-2 flex shrink-0 items-center">
          {dragHandle}
          <PinButton className="text-foreground" pinned={project.pinned} projectId={project.id} />
          {menu}
        </div>
      </div>

      {total > 0 && <TaskBar done={done} mine={myOpen} total={total} />}

      <div className="flex min-h-6 items-center justify-between gap-2 text-xs text-muted-foreground">
        <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="tabular-nums">
            {total ? t('projects.doneOf', { done, total }) : t('card.noTasks')}
          </span>
          {myOpen > 0 && (
            <Link
              className="relative z-10 after:absolute after:-inset-2 hover:underline"
              href={`/projects/${project.id}/tasks?assignee=me`}
            >
              <MineMark>{t('projects.mineShort', { n: myOpen })}</MineMark>
            </Link>
          )}
          {lastDoneAt && (
            <time dateTime={lastDoneAt} suppressHydrationWarning title={t('card.lastDone')}>
              {t('card.lastDoneAgo', { time: timeAgo(lastDoneAt, locale) })}
            </time>
          )}
        </p>
        <span aria-label={t('projects.members', { n: project.members })} className="flex shrink-0 [&>*+*]:-ms-1.5" role="img">
          {faces.map((p, i, all) => (
            <Avatar className="size-6 rounded-full ring-2 ring-card" id={p.id} key={p.id} name={p.name} src={p.avatarUrl} tone={[i, all.length]} />
          ))}
        </span>
      </div>
    </article>
  )
}
