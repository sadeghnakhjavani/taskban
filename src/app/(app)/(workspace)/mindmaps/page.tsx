import configPromise from '@payload-config'
import { Network, Users } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { relId } from '@/access/taskban/roles'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { ShareButton } from '@/components/shell/ShareDialog'
import { getColleagues } from '@/lib/workspace'

import { pageContext } from '../session'
import { MindmapActions, NewMindmap } from './MindmapControls'

export const metadata: Metadata = { title: 'Mind maps' }

/** The user's own mind maps and the ones shared with them: personal, outside any workspace. */
export default async function MindmapsPage() {
  const { locale, t, user } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const [colleagues, { docs }] = await Promise.all([
    getColleagues(user),
    payload.find({
      collection: 'mindmaps',
      depth: 0,
      limit: 100,
      overrideAccess: false,
      select: { owner: true, shares: true, title: true, updatedAt: true },
      sort: '-updatedAt',
      user,
    }),
  ])
  const when = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium' })

  return (
    <>
      <PageHeader actions={<NewMindmap />} subtitle={t('mindmaps.subtitle')} title={t('nav.mindmaps')} />
      {docs.length ? (
        <ul className="tb-rise grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {docs.map((map) => {
            const mine = String(relId(map.owner)) === String(user.id)
            return (
              <li className="flex flex-col gap-3 rounded-3xl border bg-card p-5" key={map.id}>
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-fuchsia-500/10 text-fuchsia-500">
                    <Network aria-hidden className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-bold">{map.title}</h2>
                    <p className="text-xs text-muted-foreground">{when.format(new Date(map.updatedAt))}</p>
                  </div>
                  {mine && <MindmapActions id={map.id} />}
                </div>
                <p className="text-xs text-muted-foreground">{t('mindmaps.editorSoon')}</p>
                <footer className="flex items-center justify-end">
                  {mine ? (
                    <ShareButton
                      collection="mindmaps"
                      colleagues={colleagues}
                      id={map.id}
                      shares={(map.shares ?? []).map((s) => ({
                        permission: s.permission === 'edit' ? 'edit' : 'view',
                        user: Number(relId(s.user)),
                      }))}
                      title={map.title}
                    />
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Users aria-hidden className="size-3.5" />
                      {t('share.sharedWithMe')}
                    </span>
                  )}
                </footer>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState icon={Network} text={t('mindmaps.empty')} />
      )}
    </>
  )
}
