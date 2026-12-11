'use client'

import { Link2, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { createWhiteboard, deleteWhiteboard, renameWhiteboard } from '@/app/(app)/whiteboardActions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { WhiteboardLinkDialog } from '@/components/whiteboard/WhiteboardLinkDialog'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** "New whiteboard": a title and, optionally, one of the user's projects; opens the new board. */
export const NewWhiteboard: React.FC<{ projects: Array<{ id: number; name: string }> }> = ({ projects }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [project, setProject] = useState('')
  const [pending, start] = useTransition()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const result = await createWhiteboard(title, project ? Number(project) : null)
      if (result.error || !result.id) return void toast.error(result.error ?? t('common.error'))
      setOpen(false)
      router.push(`/whiteboards/${result.id}`)
    })
  }

  return (
    <>
      <Button className="h-11 rounded-xl" data-shortcut="new" onClick={() => setOpen(true)} type="button">
        <Plus aria-hidden className="size-4" />
        {t('whiteboard.new')}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('whiteboard.new')}</DialogTitle>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="wb-title">{t('whiteboard.titleLabel')}</Label>
              <Input autoFocus id="wb-title" maxLength={120} onChange={(e) => setTitle(e.target.value)} value={title} />
            </div>
            {projects.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="wb-project">{t('whiteboard.project')}</Label>
                <select
                  className="h-10 cursor-pointer rounded-lg border border-input bg-background px-3 text-sm"
                  id="wb-project"
                  onChange={(e) => setProject(e.target.value)}
                  value={project}
                >
                  <option value="">{t('whiteboard.noProject')}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <Button className="h-11" disabled={pending || !title.trim()} type="submit">
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t('whiteboard.create')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Rename (editors) and delete (owner) for a board card. */
export const WhiteboardMenu: React.FC<{ canEdit: boolean; id: number; isOwner: boolean; title: string }> = ({
  canEdit,
  id,
  isOwner,
  title,
}) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [renaming, setRenaming] = useState(false)
  const [value, setValue] = useState(title)
  const [pending, start] = useTransition()
  if (!canEdit && !isOwner) return null

  const rename = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const result = await renameWhiteboard(id, value)
      if (result.error) return void toast.error(result.error)
      setRenaming(false)
      router.refresh()
    })
  }
  const remove = () => {
    if (!window.confirm(t('whiteboard.deleteConfirm'))) return
    start(async () => {
      const result = await deleteWhiteboard(id)
      if (result.error) return void toast.error(result.error)
      router.refresh()
    })
  }

  return (
    <>
      <DropdownMenu dir={dir}>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={t('whiteboard.more')}
            className="relative z-10 grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            disabled={pending}
            type="button"
          >
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <MoreHorizontal aria-hidden className="size-4" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canEdit && (
            <DropdownMenuItem
              onSelect={() => {
                setValue(title)
                setRenaming(true)
              }}
            >
              <Pencil aria-hidden className="size-4" />
              {t('whiteboard.rename')}
            </DropdownMenuItem>
          )}
          {isOwner && (
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={remove}>
              <Trash2 aria-hidden className="size-4" />
              {t('whiteboard.delete')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog onOpenChange={setRenaming} open={renaming}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('whiteboard.rename')}</DialogTitle>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={rename}>
            <Input autoFocus aria-label={t('whiteboard.titleLabel')} maxLength={120} onChange={(e) => setValue(e.target.value)} value={value} />
            <Button className="h-11" disabled={pending || !value.trim()} type="submit">
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t('common.save')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** The public link button on an owned board's card; green while the link is on. */
export const WhiteboardCardLink: React.FC<{ id: number; title: string; token: null | string }> = ({ id, title, token: initial }) => {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState(initial)
  useEffect(() => setToken(initial), [initial])
  return (
    <>
      <button
        className={cn(
          'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs transition-colors',
          token
            ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-300'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
        onClick={() => setOpen(true)}
        type="button"
      >
        <Link2 aria-hidden className="size-3.5" />
        {t('whiteboard.link.title')}
      </button>
      <WhiteboardLinkDialog id={id} onOpenChange={setOpen} onToken={setToken} open={open} title={title} token={token} />
    </>
  )
}
