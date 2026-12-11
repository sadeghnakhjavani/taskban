'use client'

import { Check, Loader2, Pencil, Plus, Tag, Trash2, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { COLORS } from '@/components/shell/CreateDialogs'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatNumber } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { labelField, Swatches } from './LabelPicker'

export type ManagedLabel = { color: string; id: number; name: string; uses: number }

/** Calls the REST API as the signed-in user; Payload's own error message on failure. */
const send = async (path: string, method: 'DELETE' | 'PATCH' | 'POST', data?: object) => {
  const res = await fetch(`/api/${path}`, {
    body: data ? JSON.stringify(data) : undefined,
    credentials: 'include',
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    method,
  })
  const body = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
  if (!res.ok) throw new Error(body.errors?.[0]?.message || '')
}

/**
 * The project's labels for its admins: create, rename, recolor and delete. The server allows
 * the last three to project admins only.
 */
export const LabelManager: React.FC<{ labels: ManagedLabel[]; projectId: number }> = ({
  labels,
  projectId,
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const [draft, setDraft] = useState('')
  const [draftColor, setDraftColor] = useState<string>(COLORS[labels.length % COLORS.length]!)
  const [editing, setEditing] = useState<null | number>(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState('')
  const [deleting, setDeleting] = useState<ManagedLabel | null>(null)
  const [busy, setBusy] = useState(false)

  const taken = (name: string, except?: number) =>
    labels.some(
      (l) => l.id !== except && l.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
    )

  /** Runs one request; refreshes the page on success, a toast on failure. */
  const run = async (work: () => Promise<void>, done?: string) => {
    setBusy(true)
    try {
      await work()
      if (done) toast.success(done)
      router.refresh()
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : ''
      toast.error(
        /already exists/i.test(message) ? t('label.duplicate') : message || t('common.error'),
      )
      return false
    } finally {
      setBusy(false)
    }
  }

  const create = async () => {
    const name = draft.trim()
    if (!name || busy) return
    if (taken(name)) return void toast.error(t('label.duplicate'))
    if (await run(() => send('labels', 'POST', { color: draftColor, name, project: projectId }))) {
      setDraft('')
      setDraftColor(COLORS[(labels.length + 1) % COLORS.length]!)
    }
  }

  const save = async (l: ManagedLabel) => {
    const name = editName.trim()
    if (!name || busy) return
    if (taken(name, l.id)) return void toast.error(t('label.duplicate'))
    if (await run(() => send(`labels/${l.id}`, 'PATCH', { color: editColor, name })))
      setEditing(null)
  }

  const remove = async (l: ManagedLabel) => {
    if (await run(() => send(`labels/${l.id}`, 'DELETE'), t('label.deleted'))) setDeleting(null)
  }

  const action =
    'flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-medium transition-colors disabled:cursor-default disabled:opacity-40'

  return (
    <section aria-label={t('project.tab.labels')} className="tb-rise flex flex-col gap-4">
      {/* Create: one full-width bar — name, colour, button — that wraps on narrow screens. */}
      <form
        className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:flex-row md:items-center"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        <span
          aria-hidden
          className="hidden size-10 shrink-0 place-items-center rounded-xl text-white transition-colors md:grid"
          style={{ background: draftColor }}
        >
          <Tag className="size-5" />
        </span>
        <input
          data-shortcut="new"
          aria-label={t('label.name')}
          className={cn(labelField, 'h-10 md:max-w-sm')}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('card.new.newLabel')}
          value={draft}
        />
        <div className="md:flex-1">
          <Swatches onChange={setDraftColor} value={draftColor} />
        </div>
        <Button className="h-10 md:w-auto" disabled={!draft.trim() || busy} type="submit">
          <Plus aria-hidden className="size-4" />
          {t('card.new.addLabel')}
        </Button>
      </form>

      {labels.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-16 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Tag aria-hidden className="size-6" />
          </span>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">{t('label.none')}</p>
        </div>
      ) : (
        <>
          <h2 className="text-sm text-muted-foreground">
            {t('project.tab.labels')} · {formatNumber(labels.length, locale)}
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
            {labels.map((l) => {
              const isEditing = editing === l.id
              const color = isEditing ? editColor : l.color
              return (
                <li
                  key={l.id}
                  className={cn(
                    'flex flex-col overflow-hidden rounded-2xl border bg-card transition-shadow',
                    isEditing && 'ring-2 ring-primary/30',
                  )}
                >
                  <span
                    aria-hidden
                    className="h-1.5 transition-colors"
                    style={{ background: color }}
                  />
                  <div className="flex flex-1 flex-col gap-3 p-3">
                    {isEditing ? (
                      <>
                        <input
                          aria-label={t('label.name')}
                          autoFocus
                          className={cn(labelField, 'flex-none')}
                          maxLength={40}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void save(l)
                            if (e.key === 'Escape') setEditing(null)
                          }}
                          value={editName}
                        />
                        <Swatches onChange={setEditColor} value={editColor} />
                        <div className="mt-auto flex gap-2 pt-1">
                          <button
                            className={cn(action, 'hover:bg-muted')}
                            onClick={() => setEditing(null)}
                            type="button"
                          >
                            <X aria-hidden className="size-4" />
                            {t('common.cancel')}
                          </button>
                          <button
                            className={cn(
                              action,
                              'border-primary bg-primary text-primary-foreground',
                            )}
                            disabled={busy || !editName.trim()}
                            onClick={() => void save(l)}
                            type="button"
                          >
                            {busy ? (
                              <Loader2 aria-hidden className="size-4 animate-spin" />
                            ) : (
                              <Check aria-hidden className="size-4" />
                            )}
                            {t('common.save')}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-col items-start gap-1.5">
                          <span
                            className="flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-white"
                            dir="auto"
                            style={{ background: l.color }}
                            title={l.name}
                          >
                            <Tag aria-hidden className="size-3.5 shrink-0" />
                            <span className="truncate">{l.name}</span>
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {t('label.uses', { count: formatNumber(l.uses, locale) })}
                          </span>
                        </div>
                        {/* Pinned to the bottom so the buttons line up across a row. */}
                        <div className="mt-auto flex gap-2 pt-1">
                          <button
                            aria-label={`${t('label.edit')}: ${l.name}`}
                            className={cn(
                              action,
                              'hover:border-primary/40 hover:bg-primary/5 hover:text-primary',
                            )}
                            onClick={() => {
                              setEditing(l.id)
                              setEditName(l.name)
                              setEditColor(l.color)
                            }}
                            type="button"
                          >
                            <Pencil aria-hidden className="size-4" />
                            {t('label.editShort')}
                          </button>
                          <button
                            aria-label={`${t('label.delete')}: ${l.name}`}
                            className={cn(
                              action,
                              'hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive',
                            )}
                            onClick={() => setDeleting(l)}
                            type="button"
                          >
                            <Trash2 aria-hidden className="size-4" />
                            {t('label.deleteShort')}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <Dialog onOpenChange={(open) => !open && setDeleting(null)} open={deleting !== null}>
        <DialogContent className="rounded-3xl sm:max-w-sm" dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('label.delete')}</DialogTitle>
            <DialogDescription>
              {deleting && t('label.deleteConfirm', { name: deleting.name })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button onClick={() => setDeleting(null)} type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
            <Button
              disabled={busy}
              onClick={() => deleting && void remove(deleting)}
              type="button"
              variant="destructive"
            >
              {t('label.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
