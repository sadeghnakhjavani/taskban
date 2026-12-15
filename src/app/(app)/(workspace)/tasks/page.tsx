import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { loadTaskRows } from '@/app/(app)/taskRows'
import { ProjectTasks } from '@/components/board/ProjectTasks'
import { PageHeader } from '@/components/shell/Page'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Tasks' }

/**
 * Cards from every project the user is in, in the same list as a project's Tasks tab plus a
 * project filter: all cards for the org owner/admin, all cards of the projects they run for a
 * project admin, and otherwise only the cards assigned to them.
 */
export default async function TasksPage() {
  const { t, user } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  return (
    <>
      <PageHeader compactOnPhone subtitle={t('tasks.subtitle')} title={t('nav.tasks')} />
      <ProjectTasks scope="all" {...await loadTaskRows(payload, user)} />
    </>
  )
}
