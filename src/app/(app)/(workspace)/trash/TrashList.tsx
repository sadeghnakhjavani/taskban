'use client'

import { FolderKanban, Loader2, RotateCcw, XCircle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { purgeProject, restoreProject } from '@/app/(app)/actions'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const iconButton =
  'grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors disabled:cursor-wait'

export type TrashedProject = { color: null | string; daysLeft: number; id: number; name: string }

/** Trashed projects with restore and delete-forever (the workspace owner). */
export const TrashList: React.FC<{ projects: TrashedProject[] }> = ({ projects }) => {
  const { digits, t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<null | string>(null)

  const run = (key: string, action: () => Promise<{ error?: string }>, ok: string) => {
    setBusy(key)
    start(async () => {
      const result = await action()
      setBusy(null)
      if (result.error) return void toast.error(result.error)
      toast.success(ok)
      router.refresh()
    })
  }

  return (
    <ul className="tb-rise flex flex-col gap-3">
      {projects.map((p) => (
        <li key={p.id} className="flex items-center gap-3 rounded-3xl border bg-card p-4">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-2xl text-white"
            style={{ background: p.color || '#64748b' }}
          >
            <FolderKanban aria-hidden className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{p.name}</p>
            <p className="text-xs text-muted-foreground">{t('trash.daysLeft', { n: digits(String(p.daysLeft)) })}</p>
          </div>
          {/* Restore and delete-for-good at the end of the row, as on every other trash list. */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              aria-label={t('trash.restore')}
              className={cn(iconButton, 'hover:bg-primary/10 hover:text-primary')}
              disabled={pending}
              onClick={() => run(`r${p.id}`, () => restoreProject(p.id), t('trash.restored'))}
              title={t('trash.restore')}
              type="button"
            >
              {busy === `r${p.id}` ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <RotateCcw aria-hidden className="size-4" />
              )}
            </button>
            <button
              aria-label={t('trash.purge')}
              className={cn(iconButton, 'hover:bg-destructive/10 hover:text-destructive')}
              disabled={pending}
              onClick={() => {
                if (window.confirm(t('trash.purgeConfirm'))) run(`p${p.id}`, () => purgeProject(p.id), t('trash.purged'))
              }}
              title={t('trash.purge')}
              type="button"
            >
              {busy === `p${p.id}` ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <XCircle aria-hidden className="size-4" />
              )}
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}
