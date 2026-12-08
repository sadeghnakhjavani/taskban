import { CalendarDays } from 'lucide-react'
import type { Metadata } from 'next'
import React from 'react'

import { ComingSoon } from '../ComingSoon'
import { loadProject } from '../project'

export const metadata: Metadata = { title: 'Calendar' }

export default async function ProjectCalendarPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await loadProject((await params).id)
  return <ComingSoon body={t('project.calendar.soon')} icon={CalendarDays} title={t('project.tab.calendar')} />
}
