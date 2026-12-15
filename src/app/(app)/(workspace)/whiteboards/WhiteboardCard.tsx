'use client'

import { PenTool, Users } from 'lucide-react'
import Link from 'next/link'
import React from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { TrashButton, TrashRowActions } from '@/components/shell/PersonalTrashControls'
import { ShareButton } from '@/components/shell/ShareDialog'
import { daysLeft } from '@/lib/personalTrash'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { RenameWhiteboard, WhiteboardLinkButton } from './WhiteboardControls'
import type { WhiteboardRow } from './WhiteboardsTable'

const MAX_FACES = 4

/** A whiteboard: its preview, title, members and (outside the trash) its actions. */
export const WhiteboardCard: React.FC<{
  board: WhiteboardRow
  colleagues: Colleague[]
  date: Intl.DateTimeFormat
  digits: (n: number) => string
  trash: boolean
}> = ({ board: b, colleagues, date, digits, trash }) => {
  const { t } = useI18n()
  const faces = b.members.slice(0, MAX_FACES)
  const more = b.members.length - faces.length
  // Matches the old table's actions column: hidden for a board you neither own nor (while live) can edit.
  const showActions = b.mine || (b.canEdit && !trash)

  return (
    <article
      className={cn(
        'group relative isolate flex flex-col overflow-hidden rounded-3xl border bg-card transition-all duration-200',
        'hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/5 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring',
        'motion-reduce:transition-colors motion-reduce:hover:translate-y-0 dark:hover:shadow-black/30',
      )}
    >
      <span className="grid aspect-video place-items-center overflow-hidden border-b bg-muted/30 p-4 text-teal-500">
        {b.preview ? (
          // The SVG comes from Excalidraw's exporter, saved by an editor of this board;
          // shown as an image, so no script inside it can run.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt=""
            className="max-h-full max-w-full object-contain dark:invert"
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(b.preview)}`}
          />
        ) : (
          <PenTool aria-hidden className="size-8" />
        )}
      </span>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-2">
          {trash ? (
            <span className="min-w-0 flex-1 font-bold [overflow-wrap:anywhere]" dir="auto">
              {b.title}
            </span>
          ) : (
            <Link
              className="min-w-0 flex-1 font-bold outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 hover:text-primary"
              dir="auto"
              href={`/whiteboards/${b.id}`}
            >
              {b.title}
            </Link>
          )}
          {!b.canEdit && (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {t('whiteboard.viewOnly')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {b.mine && !trash && (
            <span className="relative z-10">
              <ShareButton collection="whiteboards" colleagues={colleagues} compact id={b.id} shares={b.shares} title={b.title} />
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
              {b.mine ? (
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
              ? t('list.trash.daysLeft', { n: digits(daysLeft(b.trashedAt!)) })
              : date.format(new Date(b.updatedAt))}
          </span>
          {showActions && (
            <span className="relative z-10 flex items-center gap-1">
              {trash ? (
                <TrashRowActions id={b.id} kind="whiteboards" />
              ) : (
                <>
                  {b.mine && <WhiteboardLinkButton copyPrefix="/w/" id={b.id} title={b.title} token={b.shareToken} />}
                  {b.canEdit && <RenameWhiteboard id={b.id} title={b.title} />}
                  {b.mine && <TrashButton id={b.id} kind="whiteboards" />}
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
