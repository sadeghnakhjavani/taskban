'use client'

import { FolderPlus, Loader2, NotebookPen, Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { type AvatarValue, ProjectAvatarField } from './ProjectAvatarField'

export const COLORS = [
  '#6366f1',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#a855f7',
  '#14b8a6',
  '#64748b',
]

const field = 'h-11 rounded-xl text-base'

/** POST to the REST API as the signed-in user; Payload's own error message on failure. */
const create = async (collection: string, data: Record<string, unknown>, fallback: string) => {
  const res = await fetch(`/api/${collection}`, {
    body: JSON.stringify(data),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  const body = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
  if (!res.ok) throw new Error(body.errors?.[0]?.message || fallback)
}

export const ColorPicker: React.FC<{ onChange: (c: string) => void; value: string }> = ({
  onChange,
  value,
}) => (
  // eslint-disable-line no-unused-vars
  <div className="flex flex-wrap gap-2" role="radiogroup">
    {COLORS.map((c) => (
      <button
        key={c}
        aria-checked={value === c}
        aria-label={c}
        className={cn(
          'size-8 cursor-pointer rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110',
          value === c && 'ring-2 ring-foreground/70',
        )}
        onClick={() => onChange(c)}
        role="radio"
        style={{ background: c }}
        type="button"
      />
    ))}
  </div>
)

/**
 * "New …" button. When the free-plan quota is used up it stays visible but disabled, with the
 * reason underneath, so people know why.
 */
const Trigger: React.FC<{
  allowed: boolean
  label: MessageKey
  limitText: MessageKey
  /** Show why it is disabled under the button. */
  note?: boolean
  onClick: () => void
}> = ({ allowed, label, limitText, note = true, onClick }) => {
  const { t } = useI18n()
  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button
        data-shortcut="new"
        className="h-11 rounded-xl px-4 shadow-sm max-sm:h-9"
        disabled={!allowed}
        onClick={onClick}
      >
        <Plus aria-hidden className="size-4" />
        {t(label)}
      </Button>
      {!allowed && note && <p className="text-xs text-muted-foreground">{t(limitText)}</p>}
    </div>
  )
}

export const CreateProject: React.FC<{ allowed: boolean; note?: boolean }> = ({ allowed, note }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(COLORS[0]!)
  const [avatar, setAvatar] = useState<AvatarValue>({ url: null })
  const [uploading, setUploading] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<null | string>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim() || pending || uploading) return
    setPending(true)
    setError(null)
    try {
      await create(
        'projects',
        {
          avatar: avatar.id ?? undefined,
          color,
          description: description.trim() || undefined,
          name: name.trim(),
        },
        t('common.error'),
      )
      toast.success(t('project.created'))
      setOpen(false)
      setName('')
      setDescription('')
      setAvatar({ url: null })
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Trigger
        allowed={allowed}
        label="project.new"
        note={note}
        limitText="plan.limitProject"
        onClick={() => setOpen(true)}
      />
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
          <DialogHeader>
            <span className="mb-1 grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
              <FolderPlus aria-hidden className="size-5" />
            </span>
            <DialogTitle className="text-start">{t('project.create.title')}</DialogTitle>
            <DialogDescription className="text-start leading-6">
              {t('project.create.body')}
            </DialogDescription>
          </DialogHeader>
          <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="project-name">{t('project.name')}</Label>
              <Input
                autoFocus
                className={field}
                id="project-name"
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('project.namePlaceholder')}
                value={name}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="project-description">{t('project.description')}</Label>
              <Textarea
                className="min-h-20 rounded-xl"
                id="project-description"
                onChange={(e) => setDescription(e.target.value)}
                value={description}
              />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground/80">{t('project.color')}</span>
              <ColorPicker onChange={setColor} value={color} />
            </div>
            <ProjectAvatarField
              color={color}
              name={name}
              onChange={setAvatar}
              onUploading={setUploading}
              value={avatar}
            />
            {error && (
              <p
                className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                className="h-11 rounded-xl"
                onClick={() => setOpen(false)}
                type="button"
                variant="ghost"
              >
                {t('common.cancel')}
              </Button>
              <Button
                className="h-11 rounded-xl px-5"
                disabled={!name.trim() || pending || uploading}
                type="submit"
              >
                {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
                {pending ? t('project.creating') : t('project.create')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

export const CreateNote: React.FC<{ allowed: boolean }> = ({ allowed }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [color, setColor] = useState(COLORS[3]!)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<null | string>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if ((!title.trim() && !content.trim()) || pending) return
    setPending(true)
    setError(null)
    try {
      await create(
        'notes',
        { color, content: content.trim(), title: title.trim() || undefined },
        t('common.error'),
      )
      toast.success(t('note.created'))
      setOpen(false)
      setTitle('')
      setContent('')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Trigger
        allowed={allowed}
        label="note.new"
        limitText="plan.limitNote"
        onClick={() => setOpen(true)}
      />
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
          <DialogHeader>
            <span className="mb-1 grid size-11 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <NotebookPen aria-hidden className="size-5" />
            </span>
            <DialogTitle className="text-start">{t('note.create.title')}</DialogTitle>
          </DialogHeader>
          <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="note-title">{t('note.title')}</Label>
              <Input
                autoFocus
                className={field}
                id="note-title"
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                value={title}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="note-content">{t('note.content')}</Label>
              <Textarea
                className="min-h-32 rounded-xl leading-7"
                id="note-content"
                onChange={(e) => setContent(e.target.value)}
                placeholder={t('note.contentPlaceholder')}
                value={content}
              />
            </div>
            <ColorPicker onChange={setColor} value={color} />
            {error && (
              <p
                className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                className="h-11 rounded-xl"
                onClick={() => setOpen(false)}
                type="button"
                variant="ghost"
              >
                {t('common.cancel')}
              </Button>
              <Button
                className="h-11 rounded-xl px-5"
                disabled={(!title.trim() && !content.trim()) || pending}
                type="submit"
              >
                {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
                {pending ? t('common.saving') : t('note.create')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
