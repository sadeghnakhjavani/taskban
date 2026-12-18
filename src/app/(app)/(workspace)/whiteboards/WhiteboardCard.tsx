'use client'

import {
  CalendarDays,
  EllipsisVertical,
  Link2,
  Loader2,
  Pencil,
  PenTool,
  RotateCcw,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react'
import Link from 'next/link'
import React, { useState } from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { InfoBadge, ProjectFoot } from '@/components/shell/CardBadges'
import {
  TrashButton,
  TrashRowActions,
  usePersonalTrash,
} from '@/components/shell/PersonalTrashControls'
import { ShareButton } from '@/components/shell/ShareDialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useLinkDialog } from '@/hooks/useLinkDialog'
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
  const { dir, t } = useI18n()
  const faces = b.members.slice(0, MAX_FACES)
  const more = b.members.length - faces.length
  // Matches the old table's actions column: hidden for a board you neither own nor (while live) can edit.
  const showActions = b.mine || (b.canEdit && !trash)
  // Phones: the actions fold into one ⋮ menu; the dialogs stay mounted in the hidden desktop row.
  const [shareAsk, setShareAsk] = useState(0)
  const [renameAsk, setRenameAsk] = useState(0)
  const [, openLink] = useLinkDialog(`whiteboard:${b.id}`)
  const bin = usePersonalTrash('whiteboards', b.id)

  return (
    <article
      className={cn(
        'group relative isolate flex flex-col overflow-hidden rounded-3xl border bg-card transition-all duration-200',
        'hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/5 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring',
        'motion-reduce:transition-colors motion-reduce:hover:translate-y-0 dark:hover:shadow-black/30',
      )}
    >
      <span className="grid aspect-video place-items-center overflow-hidden border-b bg-muted/30 p-4 text-muted-foreground">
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
            <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]" dir={dir}>
              {b.title}
            </span>
          ) : (
            <Link
              className="min-w-0 flex-1 font-medium outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 hover:text-primary"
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
          {showActions && (
            <DropdownMenu dir={dir} modal={false}>
              <DropdownMenuTrigger
                aria-label={`${t('whiteboard.menu')}: ${b.title}`}
                className="relative z-10 -my-1 -me-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted sm:hidden"
                type="button"
              >
                {bin.pending ? (
                  <Loader2 aria-hidden className="size-4 animate-spin" />
                ) : (
                  <EllipsisVertical aria-hidden className="size-4" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {trash ? (
                  <>
                    <DropdownMenuItem onSelect={bin.restore}>
                      <RotateCcw aria-hidden className="size-4" />
                      {t('list.restore')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive-foreground"
                      onSelect={bin.removeForever}
                    >
                      <XCircle aria-hidden className="size-4" />
                      {t('list.deleteForever')}
                    </DropdownMenuItem>
                  </>
                ) : (
                  <>
                    {b.mine && (
                      <DropdownMenuItem onSelect={() => setShareAsk((n) => n + 1)}>
                        <Users aria-hidden className="size-4" />
                        {t('share.action')}
                      </DropdownMenuItem>
                    )}
                    {b.mine && (
                      <DropdownMenuItem onSelect={() => openLink(true)}>
                        <Link2 aria-hidden className="size-4" />
                        {t('whiteboard.link.title')}
                      </DropdownMenuItem>
                    )}
                    {b.canEdit && (
                      <DropdownMenuItem onSelect={() => setRenameAsk((n) => n + 1)}>
                        <Pencil aria-hidden className="size-4" />
                        {t('whiteboard.rename')}
                      </DropdownMenuItem>
                    )}
                    {b.mine && (
                      <DropdownMenuItem
                        className="text-destructive-foreground"
                        onSelect={bin.moveToTrash}
                      >
                        <Trash2 aria-hidden className="size-4" />
                        {t('list.trash.move')}
                      </DropdownMenuItem>
                    )}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        <div className="flex items-center gap-2">
          {b.mine && !trash && (
            <span className="relative z-10 max-sm:hidden">
              <ShareButton
                collection="whiteboards"
                colleagues={colleagues}
                compact
                id={b.id}
                openRequest={shareAsk}
                shares={b.shares}
                title={b.title}
              />
            </span>
          )}
          {faces.length > 0 ? (
            <>
              <span className="flex [&>*+*]:-ms-1.5">
                {faces.map((p, i, all) => (
                  <Avatar
                    className="size-6 rounded-full ring-2 ring-card"
                    id={p.id}
                    key={p.id}
                    name={p.name}
                    src={p.avatarUrl}
                    tone={[i, all.length]}
                  />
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

        <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <InfoBadge icon={<CalendarDays aria-hidden />}>
            {trash
              ? t('list.trash.daysLeft', { n: digits(daysLeft(b.trashedAt!)) })
              : date.format(new Date(b.updatedAt))}
          </InfoBadge>
          {showActions && (
            <span className="relative z-10 flex items-center gap-1 max-sm:hidden">
              {trash ? (
                <TrashRowActions id={b.id} kind="whiteboards" />
              ) : (
                <>
                  {b.mine && (
                    <WhiteboardLinkButton
                      copyPrefix="/w/"
                      id={b.id}
                      title={b.title}
                      token={b.shareToken}
                    />
                  )}
                  {b.canEdit && (
                    <RenameWhiteboard id={b.id} openRequest={renameAsk} title={b.title} />
                  )}
                  {b.mine && <TrashButton id={b.id} kind="whiteboards" />}
                </>
              )}
            </span>
          )}
        </div>
        {b.project && <ProjectFoot project={b.project} />}
      </div>
    </article>
  )
}
