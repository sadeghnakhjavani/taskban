'use client'

import {
  Download,
  Ellipsis,
  ExternalLink,
  Loader2,
  Pencil,
  SquareKanban,
  Trash2,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useTransition } from 'react'
import { toast } from 'sonner'

import { updateTaskFile } from '@/app/(app)/cardActions'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/providers/I18n'

/**
 * One file's actions, like an attachment on a card: an "open" icon and a ⋮ menu (show the card,
 * download, and for the card's creator, its assignees and admins: rename and delete).
 */
export const FileActions: React.FC<{
  fileId: number
  filename: string
  manage: boolean
  name: string
  projectId: number
  taskId: number
  url: string
}> = ({ fileId, filename, manage, name, projectId, taskId, url }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()

  const run = (next: null | string, ok: string) =>
    start(async () => {
      const result = await updateTaskFile(taskId, fileId, next)
      if (result.error) return void toast.error(result.error)
      toast.success(ok)
      router.refresh()
    })

  return (
    <div className="mt-auto flex items-center justify-end gap-1 pt-2">
      <a
        aria-label={t('card.attach.open')}
        className="grid size-9 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        href={url}
        rel="noreferrer"
        target="_blank"
        title={t('card.attach.open')}
      >
        <ExternalLink aria-hidden className="size-4" />
      </a>
      <DropdownMenu dir={dir} modal={false}>
        <DropdownMenuTrigger
          aria-label={t('card.attach.menu')}
          className="grid size-9 cursor-pointer place-items-center rounded-lg bg-muted/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          disabled={pending}
          title={t('card.attach.menu')}
        >
          {pending ? (
            <Loader2 aria-hidden className="size-4 animate-spin" />
          ) : (
            <Ellipsis aria-hidden className="size-4" />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem asChild>
            <Link href={`/projects/${projectId}?card=${taskId}`}>
              <SquareKanban aria-hidden />
              {t('project.files.openCard')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a download={filename} href={url}>
              <Download aria-hidden />
              {t('project.files.download')}
            </a>
          </DropdownMenuItem>
          {manage && (
            <>
              <DropdownMenuItem
                onSelect={() => {
                  const next = window.prompt(t('project.files.renamePrompt'), name)
                  if (next && next.trim() && next.trim() !== name)
                    run(next, t('project.files.renamed'))
                }}
              >
                <Pencil aria-hidden />
                {t('project.files.rename')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  if (window.confirm(t('project.files.deleteConfirm')))
                    run(null, t('project.files.deleted'))
                }}
                variant="destructive"
              >
                <Trash2 aria-hidden className="text-destructive" />
                {t('project.files.delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
