import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { loadTaskRows } from '@/app/(app)/taskRows'
import { ProjectTasks } from '@/components/board/ProjectTasks'
import { PageHeader } from '@/components/shell/Page'
import { loadCreateContext } from '@/lib/createContext'
import { WITH_TRASHED } from '@/lib/taskTrash'

import { pageContext } from '../session'
import { TasksActions, TasksPhoneNew, TasksPhoneTrash } from './TasksActions'

export const metadata: Metadata = { title: 'Tasks' }

/**
 * Cards from every project the user is in, in the same list as a project's Tasks tab plus a
 * project filter: all cards for the org owner/admin, all cards of the projects they run for a
 * project admin, and otherwise only the cards assigned to them. `?view=trash`: the cards in the
 * trash instead, to restore or delete for good.
 */
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>
}) {
  const { t, user, workspace } = await pageContext()
  const trash = (await searchParams).view === 'trash'
  const payload = await getPayload({ config: configPromise })
  const [rows, { reminderProjects }] = await Promise.all([
    loadTaskRows(payload, user, undefined, { trash }),
    loadCreateContext(user),
  ])
  // A new task goes in one of this workspace's live projects (the form's chip changes which).
  const live = Object.values(reminderProjects).filter((p) => !p.archived)
  const here = live.filter((p) => p.workspace === workspace.active.id)
  const { totalDocs: trashCount } = trash
    ? { totalDocs: rows.tasks.length }
    : await payload.count({
        collection: 'tasks',
        context: WITH_TRASHED,
        overrideAccess: false,
        user,
        where: {
          and: [
            { project: { in: rows.projects.length ? rows.projects.map((p) => p.id) : [0] } },
            { trashedAt: { exists: true } },
          ],
        },
      })
  return (
    <>
      <PageHeader
        actions={
          <TasksActions
            meId={user.id}
            projects={here.length ? here : live}
            trash={trash}
            trashCount={trashCount}
          />
        }
        className="max-sm:hidden"
        subtitle={t(trash ? 'list.trash' : 'tasks.subtitle')}
        title={t('nav.tasks')}
      />
      <ProjectTasks
        key={trash ? 'trash' : 'live'}
        phoneNew={<TasksPhoneNew meId={user.id} projects={here.length ? here : live} />}
        phoneTrash={<TasksPhoneTrash trash={trash} trashCount={trashCount} />}
        scope="all"
        trash={trash}
        {...rows}
      />
    </>
  )
}
