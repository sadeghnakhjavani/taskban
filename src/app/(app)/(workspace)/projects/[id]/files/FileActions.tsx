'use client'

import { Loader2, Pencil, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useTransition } from 'react'
import { toast } from 'sonner'

import { updateTaskFile } from '@/app/(app)/cardActions'
import { useI18n } from '@/providers/I18n'

/** Rename / delete for one file (shown only to the card's creator, its assignees and admins). */
export const FileActions: React.FC<{ className: string; fileId: number; name: string; taskId: number }> = ({
  className,
  fileId,
  name,
  taskId,
}) => {
  const { t } = useI18n()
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
    <div className="flex gap-2">
      <button
        className={className}
        disabled={pending}
        onClick={() => {
          const next = window.prompt(t('project.files.renamePrompt'), name)
          if (next && next.trim() && next.trim() !== name) run(next, t('project.files.renamed'))
        }}
        type="button"
      >
        {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Pencil aria-hidden className="size-4" />}
        {t('project.files.rename')}
      </button>
      <button
        className={`${className} hover:!border-destructive/40 hover:!bg-destructive/5 hover:!text-destructive`}
        disabled={pending}
        onClick={() => {
          if (window.confirm(t('project.files.deleteConfirm'))) run(null, t('project.files.deleted'))
        }}
        type="button"
      >
        <Trash2 aria-hidden className="size-4" />
        {t('project.files.delete')}
      </button>
    </div>
  )
}
