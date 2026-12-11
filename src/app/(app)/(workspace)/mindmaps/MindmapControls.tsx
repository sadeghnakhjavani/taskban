'use client'

import { Loader2, Plus, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { createMindmap, deleteMindmap } from '@/app/(app)/shareActions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/providers/I18n'

export const NewMindmap: React.FC = () => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [pending, start] = useTransition()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const result = await createMindmap(title)
      if (result.error) return void toast.error(result.error)
      setTitle('')
      setOpen(false)
      router.push(`/mindmaps/${result.id}`)
    })
  }

  return (
    <>
      <Button className="h-11 rounded-xl" data-shortcut="new" onClick={() => setOpen(true)} type="button">
        <Plus aria-hidden className="size-4" />
        {t('mindmaps.new')}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('mindmaps.new')}</DialogTitle>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="mindmap-title">{t('mindmaps.titleLabel')}</Label>
              <Input autoFocus id="mindmap-title" maxLength={120} onChange={(e) => setTitle(e.target.value)} value={title} />
            </div>
            <Button className="h-11" disabled={pending || !title.trim()} type="submit">
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t('mindmaps.create')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

export const MindmapActions: React.FC<{ id: number }> = ({ id }) => {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      aria-label={t('mindmaps.delete')}
      className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t('mindmaps.deleteConfirm'))) return
        start(async () => {
          const result = await deleteMindmap(id)
          if (result.error) return void toast.error(result.error)
          router.refresh()
        })
      }}
      title={t('mindmaps.delete')}
      type="button"
    >
      {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
    </button>
  )
}
