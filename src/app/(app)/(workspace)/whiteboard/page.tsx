import configPromise from '@payload-config'
import { PenTool, Users } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

import { relId, sameId } from '@/access/taskban/roles'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { ShareButton } from '@/components/shell/ShareDialog'
import { getColleagues } from '@/lib/workspace'

import { pageContext } from '../session'
import { NewWhiteboard, WhiteboardMenu } from './WhiteboardControls'

export const metadata: Metadata = { title: 'Whiteboard' }

/** The user's own whiteboards and the ones shared with them: personal, outside any workspace. */
export default async function WhiteboardsPage() {
  const { locale, t, user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const [colleagues, { docs }] = await Promise.all([
    getColleagues(user),
    payload.find({
      collection: 'whiteboards',
      depth: 0,
      limit: 200,
      overrideAccess: false,
      select: { owner: true, preview: true, project: true, shares: true, shareToken: true, title: true, updatedAt: true },
      sort: '-updatedAt',
      user,
    }),
  ])
  const when = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })
  const owners = new Map<string, string>()
  const otherOwners = [...new Set(docs.map((d) => String(relId(d.owner))).filter((id) => id !== String(user.id)))]
  if (otherOwners.length) {
    const { docs: people } = await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { mobile: true, name: true },
      where: { id: { in: otherOwners } },
    })
    for (const p of people) owners.set(String(p.id), p.name || p.mobile)
  }

  return (
    <>
      <PageHeader
        actions={<NewWhiteboard projects={workspace.projects.map((p) => ({ id: p.id, name: p.name }))} />}
        subtitle={t('whiteboard.subtitle')}
        title={t('nav.whiteboard')}
      />
      {docs.length ? (
        <ul className="tb-rise grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {docs.map((board) => {
            const mine = sameId(board.owner, user.id)
            const myShare = (board.shares ?? []).find((s) => sameId(s.user, user.id))
            const canEdit = mine || myShare?.permission === 'edit'
            const shares = (board.shares ?? []).map((s) => ({
              permission: s.permission === 'edit' ? ('edit' as const) : ('view' as const),
              user: Number(relId(s.user)),
            }))
            return (
              <li className="group relative flex flex-col overflow-hidden rounded-3xl border bg-card transition-shadow hover:shadow-md" key={board.id}>
                <div className="tb-wb-preview relative grid aspect-[16/9] place-items-center overflow-hidden border-b bg-muted/30 p-4">
                  {board.preview ? (
                    // The SVG comes from Excalidraw's exporter, saved by an editor of this board;
                    // shown as an image, so no script inside it can run.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img alt="" className="max-h-full max-w-full object-contain dark:invert" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(board.preview)}`} />
                  ) : (
                    <PenTool aria-hidden className="size-8 text-teal-500/50" />
                  )}
                </div>
                <div className="flex items-start gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-bold" dir="auto">
                      <Link className="after:absolute after:inset-0" href={`/whiteboard/${board.id}`}>
                        {board.title}
                      </Link>
                    </h2>
                    <p className="text-xs text-muted-foreground">{when.format(new Date(board.updatedAt))}</p>
                  </div>
                  <WhiteboardMenu canEdit={canEdit} id={board.id} isOwner={mine} title={board.title} />
                </div>
                <footer className="relative z-10 flex items-center justify-between gap-2 px-4 pb-4 text-xs text-muted-foreground">
                  {mine ? (
                    <ShareButton collection="whiteboards" colleagues={colleagues} id={board.id} shares={shares} title={board.title} />
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Users aria-hidden className="size-3.5" />
                      {t('whiteboard.sharedBy', { name: owners.get(String(relId(board.owner))) ?? '' })}
                    </span>
                  )}
                  {!canEdit && <span className="rounded-full bg-muted px-2 py-0.5">{t('whiteboard.viewOnly')}</span>}
                  {mine && board.shareToken && <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-600 dark:text-emerald-300">{t('whiteboard.link.badge')}</span>}
                </footer>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState icon={PenTool} text={t('whiteboard.empty')} />
      )}
    </>
  )
}
