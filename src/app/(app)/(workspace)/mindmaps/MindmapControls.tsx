'use client'

import { Loader2, Pencil } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { createMindmap, renameMindmap } from '@/app/(app)/shareActions'
import { CREATE_DIALOG, CREATE_FORM, CreateFooter, CreateHeader, CreateTitle } from '@/components/shell/CreateForm'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/providers/I18n'

/**
 * A title; opens the new mind map. No visible button of its own: the "+" menu
 * (`onClose`), `?new=1` links and the `N` shortcut are what open it.
 */
export const NewMindmap: React.FC<{
  /** Given by the "+" menu: the form is open from the start, over any page. */
  onClose?: () => void
}> = ({ onClose }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpenState] = useState(Boolean(onClose))
  const setOpen = (next: boolean) => {
    setOpenState(next)
    if (!next) onClose?.()
  }
  const [title, setTitle] = useState('')
  const [pending, start] = useTransition()

  // `/mindmaps?new=1` opens this dialog at once.
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('new') !== '1') return
    url.searchParams.delete('new')
    window.history.replaceState(window.history.state, '', url)
    setOpenState(true)
  }, [])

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
      {!onClose && (
        <button className="hidden" data-shortcut="new" onClick={() => setOpen(true)} tabIndex={-1} type="button" />
      )}
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent aria-describedby={undefined} className={CREATE_DIALOG} dir={dir}>
          <form className={CREATE_FORM} onSubmit={submit}>
            <DialogTitle className="sr-only">{t('mindmaps.new')}</DialogTitle>
            <CreateHeader>
              <CreateTitle
                label={t('mindmaps.titleLabel')}
                maxLength={120}
                onChange={setTitle}
                placeholder={t('mindmaps.titleLabel')}
                value={title}
              />
            </CreateHeader>
            <CreateFooter
              disabled={!title.trim()}
              onCancel={() => setOpen(false)}
              pending={pending}
              submit={t('mindmaps.create')}
            />
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** The pencil of a row: renames the mind map (its owner only). */
export const RenameMindmap: React.FC<{
  id: number
  /** A number that grows each time a menu wants the dialog open (0: never asked). */
  openRequest?: number
  title: string
}> = ({ id, openRequest, title }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(title)
  const [pending, start] = useTransition()
  useEffect(() => {
    if (!openRequest) return
    setValue(title)
    setOpen(true)
  }, [openRequest]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const result = await renameMindmap(id, value)
      if (result.error) return void toast.error(result.error)
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <>
      <button
        aria-label={`${t('mindmaps.rename')}: ${title}`}
        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
        onClick={() => {
          setValue(title)
          setOpen(true)
        }}
        title={t('mindmaps.rename')}
        type="button"
      >
        <Pencil aria-hidden className="size-4" />
      </button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('mindmaps.rename')}</DialogTitle>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`mindmap-rename-${id}`}>{t('mindmaps.titleLabel')}</Label>
              <Input
                autoFocus
                id={`mindmap-rename-${id}`}
                maxLength={120}
                onChange={(e) => setValue(e.target.value)}
                value={value}
              />
            </div>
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
