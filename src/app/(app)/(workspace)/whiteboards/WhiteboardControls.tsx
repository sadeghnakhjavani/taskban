'use client'

import { Link2, Loader2, Pencil } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { createWhiteboard, renameWhiteboard } from '@/app/(app)/whiteboardActions'
import { useLinkDialog } from '@/hooks/useLinkDialog'
import { CopyLinkButton, ShareIconButton } from '@/components/shell/CopyLinkButton'
import { CREATE_DIALOG, CREATE_FORM, CreateField, CreateFooter, CreateHeader, CreateTitle } from '@/components/shell/CreateForm'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { WhiteboardLinkDialog } from '@/components/whiteboard/WhiteboardLinkDialog'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/**
 * A title and, optionally, one of the user's projects; opens the new board. No visible button of
 * its own: the "+" menu (`onClose`), `?new=1` links and the `N` shortcut are what open it.
 */
export const NewWhiteboard: React.FC<{
  /** Given by the "+" menu: the form is open from the start, over any page. */
  onClose?: () => void
  projects: Array<{ id: number; name: string }>
}> = ({ onClose, projects }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpenState] = useState(Boolean(onClose))
  const setOpen = (next: boolean) => {
    setOpenState(next)
    if (!next) onClose?.()
  }
  const [title, setTitle] = useState('')
  const [project, setProject] = useState('')
  const [pending, start] = useTransition()

  // `/whiteboards?new=1` opens this dialog at once.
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
      const result = await createWhiteboard(title, project ? Number(project) : null)
      if (result.error || !result.id) return void toast.error(result.error ?? t('common.error'))
      setOpen(false)
      router.push(`/whiteboards/${result.id}`)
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
            <DialogTitle className="sr-only">{t('whiteboard.new')}</DialogTitle>
            <CreateHeader>
              <CreateTitle
                label={t('whiteboard.titleLabel')}
                maxLength={120}
                onChange={setTitle}
                placeholder={t('whiteboard.titleLabel')}
                value={title}
              />
              {projects.length > 0 && (
                <CreateField label={t('whiteboard.project')}>
                  <NativeSelect
                    aria-label={t('whiteboard.project')}
                    className="h-9"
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
                  </NativeSelect>
                </CreateField>
              )}
            </CreateHeader>
            <CreateFooter
              disabled={!title.trim()}
              onCancel={() => setOpen(false)}
              pending={pending}
              submit={t('whiteboard.create')}
            />
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** The pencil of a row: renames the board (its owner and edit shares). */
export const RenameWhiteboard: React.FC<{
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
      const result = await renameWhiteboard(id, value)
      if (result.error) return void toast.error(result.error)
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <>
      <button
        aria-label={`${t('whiteboard.rename')}: ${title}`}
        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
        onClick={() => {
          setValue(title)
          setOpen(true)
        }}
        title={t('whiteboard.rename')}
        type="button"
      >
        <Pencil aria-hidden className="size-4" />
      </button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('whiteboard.rename')}</DialogTitle>
          </DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <Input
              autoFocus
              aria-label={t('whiteboard.titleLabel')}
              maxLength={120}
              onChange={(e) => setValue(e.target.value)}
              value={value}
            />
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

/** The public link icon of an owned board; green while the link is on. */
export const WhiteboardLinkButton: React.FC<{
  /** Adds the copy icon after the link icon (green once there is a link), for this path prefix. */
  copyPrefix?: string
  id: number
  title: string
  token: null | string
}> = ({ copyPrefix, id, title, token: initial }) => {
  const { t } = useI18n()
  const [open, setOpen] = useLinkDialog(`whiteboard:${id}`)
  const [token, setToken] = useState(initial)
  useEffect(() => setToken(initial), [initial])
  return (
    <>
      {copyPrefix && token ? (
        <>
          <CopyLinkButton path={`${copyPrefix}${token}`} />
          <ShareIconButton onClick={() => setOpen(true)} />
        </>
      ) : (
        <button
          aria-label={t('whiteboard.link.title')}
          className={cn(
            'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors',
            token && !copyPrefix
              ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-300'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
          onClick={() => setOpen(true)}
          title={t('whiteboard.link.title')}
          type="button"
        >
          <Link2 aria-hidden className="size-4" />
        </button>
      )}
      <WhiteboardLinkDialog
        id={id}
        onOpenChange={setOpen}
        onToken={setToken}
        open={open}
        title={title}
        token={token}
      />
    </>
  )
}
