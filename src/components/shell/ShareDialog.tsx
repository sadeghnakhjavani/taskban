'use client'

import { Loader2, Share2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { setShares, type SharePermission, type ShareRow } from '@/app/(app)/shareActions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { Avatar } from './Avatar'

type Choice = 'none' | SharePermission

/**
 * Shares a personal note or mind map with colleagues (people in the user's workspaces or
 * projects), each with view or edit rights.
 */
export const ShareButton: React.FC<{
  className?: string
  collection: 'mindmaps' | 'notes'
  colleagues: Colleague[]
  id: number
  shares: ShareRow[]
  title: string
}> = ({ className, collection, colleagues, id, shares, title }) => {
  const { digits, dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [choice, setChoice] = useState<Record<number, Choice>>(() =>
    Object.fromEntries(shares.map((s) => [s.user, s.permission])),
  )

  const save = () =>
    start(async () => {
      const rows = Object.entries(choice)
        .filter(([, c]) => c !== 'none')
        .map(([user, permission]) => ({ permission: permission as SharePermission, user: Number(user) }))
      const result = await setShares(collection, id, rows)
      if (result.error) return void toast.error(result.error)
      toast.success(t('share.saved'))
      setOpen(false)
      router.refresh()
    })

  const count = shares.length
  return (
    <>
      <button
        aria-label={t('share.action')}
        className={cn(
          'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
          className,
        )}
        onClick={() => setOpen(true)}
        type="button"
      >
        <Share2 aria-hidden className="size-3.5" />
        {count ? t('share.count', { count: digits(String(count)) }) : t('share.action')}
      </button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('share.title', { title })}</DialogTitle>
            <DialogDescription>{t('share.hint')}</DialogDescription>
          </DialogHeader>
          {colleagues.length ? (
            <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
              {colleagues.map((person) => (
                <li className="flex items-center gap-3 rounded-xl p-2 hover:bg-muted/60" key={person.id}>
                  <Avatar className="size-8" id={person.id} name={person.name} src={person.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{person.name || t('team.noName')}</span>
                    <bdi className="block text-xs text-muted-foreground tabular-nums" dir="ltr">
                      {digits(person.mobile.replace(/^\+98/, '0'))}
                    </bdi>
                  </span>
                  <select
                    aria-label={t('share.permission')}
                    className="h-9 cursor-pointer rounded-lg border border-input bg-background px-2 text-sm"
                    onChange={(e) => setChoice((c) => ({ ...c, [person.id]: e.target.value as Choice }))}
                    value={choice[person.id] ?? 'none'}
                  >
                    <option value="none">{t('share.none')}</option>
                    <option value="view">{t('share.view')}</option>
                    <option value="edit">{t('share.edit')}</option>
                  </select>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t('share.noColleagues')}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)} type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
            <Button disabled={pending || !colleagues.length} onClick={save} type="button">
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t('common.save')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
