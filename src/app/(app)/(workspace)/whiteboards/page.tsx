import configPromise from '@payload-config'
import { PenTool, Users } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

import { relId, sameId } from '@/access/taskban/roles'
import { AvatarStack } from '@/components/shell/AvatarStack'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { ShareButton } from '@/components/shell/ShareDialog'
import { getColleagues, mediaUrl } from '@/lib/workspace'

import { pageContext } from '../session'
import { NewWhiteboard, WhiteboardCardLink, WhiteboardMenu } from './WhiteboardControls'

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
  // Owners and everyone a board is shared with, for the names and faces on the cards. Mobile numbers
  // are not loaded: people a board is shared with need not know each other.
  const people = new Map<string, { avatarUrl: null | string; id: number; name: null | string }>()
  const ids = [...new Set(docs.flatMap((d) => [d.owner, ...(d.shares ?? []).map((s) => s.user)]).map((v) => String(relId(v))))]
  if (ids.length) {
    const { docs: found } = await payload.find({
      collection: 'users',
      depth: 1,
      overrideAccess: true,
      pagination: false,
      select: { avatar: true, name: true },
      where: { id: { in: ids } },
    })
    for (const p of found) people.set(String(p.id), { avatarUrl: mediaUrl(p.avatar), id: p.id, name: p.name ?? null })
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
            const sharees = shares.flatMap((s) => people.get(String(s.user)) ?? [])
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
                      <Link className="after:absolute after:inset-0" href={`/whiteboards/${board.id}`}>
                        {board.title}
                      </Link>
                    </h2>
                    <p className="text-xs text-muted-foreground">{when.format(new Date(board.updatedAt))}</p>
                  </div>
                  <WhiteboardMenu canEdit={canEdit} id={board.id} isOwner={mine} title={board.title} />
                </div>
                <footer className="relative z-10 flex items-center justify-between gap-2 px-4 pb-4 text-xs text-muted-foreground">
                  {mine ? (
                    <span className="flex items-center gap-1">
                      <ShareButton collection="whiteboards" colleagues={colleagues} id={board.id} shares={shares} title={board.title} />
                      <WhiteboardCardLink id={board.id} title={board.title} token={board.shareToken ?? null} />
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Users aria-hidden className="size-3.5" />
                      {t('whiteboard.sharedBy', { name: people.get(String(relId(board.owner)))?.name ?? t('team.noName') })}
                    </span>
                  )}
                  <span className="ms-auto flex shrink-0 items-center gap-2">
                    {!canEdit && <span className="rounded-full bg-muted px-2 py-0.5">{t('whiteboard.viewOnly')}</span>}
                    <AvatarStack people={sharees} />
                  </span>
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
