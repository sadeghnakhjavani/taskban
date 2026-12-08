import { Users } from 'lucide-react'
import type { Metadata } from 'next'
import React from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { localizeDigits } from '@/lib/i18n/digits'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Team' }

export default async function TeamPage() {
  const { locale, t, workspace } = await pageContext()
  const people = workspace.teammates
  return (
    <>
      <PageHeader subtitle={t('team.subtitle')} title={t('nav.team')} />
      {people.length > 1 ? (
        <ul className="tb-rise grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {people.map((person) => (
            <li key={person.id} className="flex items-center gap-4 rounded-3xl border bg-card p-4">
              <Avatar className="size-12" id={person.id} name={person.name} src={person.avatarUrl} />
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {person.name || t('team.noName')}
                  {person.you && <span className="ms-2 text-xs font-medium text-primary">({t('team.you')})</span>}
                </p>
                <bdi className="text-sm text-muted-foreground tabular-nums" dir="ltr">
                  {localizeDigits(person.mobile.replace(/^\+98/, '0'), locale)}
                </bdi>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Users} text={t('team.empty')} />
      )}
    </>
  )
}
