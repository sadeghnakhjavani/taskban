'use client'

import {
  CalendarDays,
  EllipsisVertical,
  Link2,
  Loader2,
  Pencil,
  Network,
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

import { MindmapLinkButton } from '@/components/mindmap/MindmapLink'

import { RenameMindmap } from './MindmapControls'
import type { MindmapRow } from './MindmapsTable'

const MAX_FACES = 4

/** The background colour the mind map library drew its preview on (a CSS colour), if any. */
const previewBackground = (svg: null | string) =>
  svg?.match(/^<svg[^>]*style="[^"]*background-color:\s*([^;"]+)/)?.[1]?.trim()

/** A mind map: its preview, title, members and (outside the trash) its actions. */
export const MindmapCard: React.FC<{
  map: MindmapRow
  colleagues: Colleague[]
  date: Intl.DateTimeFormat
  digits: (n: number) => string
  trash: boolean
}> = ({ map: m, colleagues, date, digits, trash }) => {
  const { dir, t } = useI18n()
  const faces = m.members.slice(0, MAX_FACES)
  const more = m.members.length - faces.length
  // Only the owner has actions.
  const showActions = m.mine
  // Phones: the actions fold into one ⋮ menu; the dialogs stay mounted in the hidden desktop row.
  const [shareAsk, setShareAsk] = useState(0)
  const [renameAsk, setRenameAsk] = useState(0)
  const [, openLink] = useLinkDialog(`mindmap:${m.id}`)
  const bin = usePersonalTrash('mindmaps', m.id)

  return (
    <article
      className={cn(
        'group relative isolate flex flex-col overflow-hidden rounded-3xl border bg-card transition-all duration-200',
        'hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/5 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring',
        'motion-reduce:transition-colors motion-reduce:hover:translate-y-0 dark:hover:shadow-black/30',
      )}
    >
      <span
        className="grid aspect-video place-items-center overflow-hidden border-b bg-muted text-muted-foreground"
        // The map's own background fills the box around the whole (never cropped) map.
        style={{ backgroundColor: previewBackground(m.preview) }}
      >
        {m.preview ? (
          // The SVG comes from the mind map library's own exporter, saved by an editor of this
          // map;
          // shown as an image, so no script inside it can run.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt=""
            className="size-full object-contain object-center"
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(m.preview)}`}
          />
        ) : (
          <Network aria-hidden className="size-8" />
        )}
      </span>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-2">
          {trash ? (
            <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]" dir={dir}>
              {m.title}
            </span>
          ) : (
            <Link
              className="min-w-0 flex-1 font-medium outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 hover:text-primary"
              dir="auto"
              href={`/mindmaps/${m.id}`}
            >
              {m.title}
            </Link>
          )}
          {showActions && (
            <DropdownMenu dir={dir} modal={false}>
              <DropdownMenuTrigger
                aria-label={`${t('mindmaps.menu')}: ${m.title}`}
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
                    {m.mine && (
                      <DropdownMenuItem onSelect={() => setShareAsk((n) => n + 1)}>
                        <Users aria-hidden className="size-4" />
                        {t('share.action')}
                      </DropdownMenuItem>
                    )}
                    {m.mine && (
                      <DropdownMenuItem onSelect={() => openLink(true)}>
                        <Link2 aria-hidden className="size-4" />
                        {t('mindmaps.link.title')}
                      </DropdownMenuItem>
                    )}
                    {(
                      <DropdownMenuItem onSelect={() => setRenameAsk((n) => n + 1)}>
                        <Pencil aria-hidden className="size-4" />
                        {t('mindmaps.rename')}
                      </DropdownMenuItem>
                    )}
                    {m.mine && (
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
          {m.mine && !trash && (
            <span className="relative z-10 max-sm:hidden">
              <ShareButton
                collection="mindmaps"
                colleagues={colleagues}
                compact
                id={m.id}
                openRequest={shareAsk}
                shares={m.shares}
                title={m.title}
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

        <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <InfoBadge icon={<CalendarDays aria-hidden />}>
            {trash
              ? t('list.trash.daysLeft', { n: digits(daysLeft(m.trashedAt!)) })
              : date.format(new Date(m.updatedAt))}
          </InfoBadge>
          {showActions && (
            <span className="relative z-10 flex items-center gap-1 max-sm:hidden">
              {trash ? (
                <TrashRowActions id={m.id} kind="mindmaps" />
              ) : (
                <>
                  {m.mine && (
                    <MindmapLinkButton
                      copyPrefix="/mm/"
                      id={m.id}
                      title={m.title}
                      token={m.shareToken}
                    />
                  )}
                  <RenameMindmap id={m.id} openRequest={renameAsk} title={m.title} />
                  {m.mine && <TrashButton id={m.id} kind="mindmaps" />}
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
