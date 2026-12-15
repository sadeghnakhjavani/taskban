'use client'

import { Network, Users } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { TrashButton, TrashRowActions } from '@/components/shell/PersonalTrashControls'
import { ShareButton } from '@/components/shell/ShareDialog'
import { MindmapLinkButton } from '@/components/mindmap/MindmapLink'
import { daysLeft } from '@/lib/personalTrash'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { RenameMindmap } from './MindmapControls'
import type { MindmapRow } from './MindmapsTable'

const MAX_FACES = 4

/** A mind map: its icon, title, members and (outside the trash) its actions. */
export const MindmapCard: React.FC<{
  colleagues: Colleague[]
  date: Intl.DateTimeFormat
  digits: (n: number) => string
  map: MindmapRow
  trash: boolean
}> = ({ colleagues, date, digits, map: m, trash }) => {
  const { t } = useI18n()
  const faces = m.members.slice(0, MAX_FACES)
  const more = m.members.length - faces.length

  return (
    <article
      className={cn(
        'group relative isolate flex flex-col overflow-hidden rounded-3xl border bg-card transition-all duration-200',
        'hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/5 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring',
        'motion-reduce:transition-colors motion-reduce:hover:translate-y-0 dark:hover:shadow-black/30',
      )}
    >
      <span className="grid aspect-video place-items-center overflow-hidden border-b bg-fuchsia-500/10 p-4 text-fuchsia-500">
        {m.preview ? (
          // The SVG comes from the mind map library's own exporter, saved by an editor of this
          // map; shown as an image, so no script inside it can run.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt=""
            className="max-h-full max-w-full object-contain"
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.preview)}`}
          />
        ) : (
          <Network aria-hidden className="size-10" />
        )}
      </span>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {trash ? (
          <span className="min-w-0 font-bold [overflow-wrap:anywhere]" dir="auto">
            {m.title}
          </span>
        ) : (
          <Link
            aria-label={t('mindmaps.open', { title: m.title })}
            className="min-w-0 font-bold outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 hover:text-primary"
            dir="auto"
            href={`/mindmaps/${m.id}`}
          >
            {m.title}
          </Link>
        )}

        <div className="flex items-center gap-2">
          {m.mine && !trash && (
            <span className="relative z-10">
              <ShareButton collection="mindmaps" colleagues={colleagues} compact id={m.id} shares={m.shares} title={m.title} />
            </span>
          )}
          {faces.length > 0 ? (
            <>
              <span className="flex [&>*+*]:-ms-1.5">
                {faces.map((p) => (
                  <Avatar className="size-6 rounded-full ring-2 ring-card" id={p.id} key={p.id} name={p.name} src={p.avatarUrl} />
                ))}
              </span>
              {more > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                  +{digits(more)}
                </span>
              )}
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              {m.mine ? (
                t('list.owner.me')
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <Users aria-hidden className="size-3.5" />
                  {t('share.sharedWithMe')}
                </span>
              )}
            </span>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span>
            {trash
              ? t('list.trash.daysLeft', { n: digits(daysLeft(m.trashedAt!)) })
              : date.format(new Date(m.updatedAt))}
          </span>
          {m.mine && (
            <span className="relative z-10 flex items-center gap-1">
              {trash ? (
                <TrashRowActions id={m.id} kind="mindmaps" />
              ) : (
                <>
                  <MindmapLinkButton copyPrefix="/mm/" id={m.id} title={m.title} token={m.shareToken} />
                  <RenameMindmap id={m.id} title={m.title} />
                  <TrashButton id={m.id} kind="mindmaps" />
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
