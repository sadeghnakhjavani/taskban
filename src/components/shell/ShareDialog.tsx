'use client'

import { Loader2, Search, UserPlus, Users, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  setShares,
  type ShareInvite,
  type SharePermission,
  type ShareRow,
} from '@/app/(app)/shareActions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/native-select'
import { normalizeIranMobile } from '@/lib/mobile/normalize'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { Avatar } from './Avatar'

type Choice = 'none' | SharePermission

const toAscii = (v: string) =>
  v
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
const localMobile = (m: string) => m.replace(/^\+98/, '0')

const PermissionSelect: React.FC<{
  onChange: (c: Choice) => void
  value: Choice
  withNone?: boolean
}> = ({ onChange, value, withNone = true }) => {
  // eslint-disable-line no-unused-vars
  const { t } = useI18n()
  return (
    <NativeSelect
      aria-label={t('share.permission')}
      onChange={(e) => onChange(e.target.value as Choice)}
      value={value}
    >
      {withNone && <option value="none">{t('share.none')}</option>}
      <option value="view">{t('share.view')}</option>
      <option value="edit">{t('share.edit')}</option>
    </NativeSelect>
  )
}

/**
 * Shares a personal note, mind map or whiteboard, with view or edit rights: with anyone in the user's
 * workspaces (searchable by name or number), or with anyone else by mobile number — people who
 * have not signed up yet get an account that signs in with a code.
 */
export const ShareButton: React.FC<{
  className?: string
  /** An icon only (tinted while the item is shared), for table rows. */
  compact?: boolean
  collection: 'mindmaps' | 'notes' | 'whiteboards'
  colleagues: Colleague[]
  id: number
  /** Called with the saved rows instead of refreshing the page. */
  onSaved?: (rows: ShareRow[]) => void // eslint-disable-line no-unused-vars
  /** A number that grows each time a menu wants the dialog open (0: never asked). */
  openRequest?: number
  shares: ShareRow[]
  title: string
  /** Own trigger instead of the default "Share" button. */
  trigger?: (open: () => void) => React.ReactNode // eslint-disable-line no-unused-vars
}> = ({ className, collection, colleagues, compact, id, onSaved, openRequest, shares, title, trigger }) => {
  const { digits, dir, t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [query, setQuery] = useState('')
  const [invites, setInvites] = useState<ShareInvite[]>([])
  const [choice, setChoice] = useState<Record<number, Choice>>(() =>
    Object.fromEntries(shares.map((s) => [s.user, s.permission])),
  )

  const openDialog = () => {
    setChoice(Object.fromEntries(shares.map((s) => [s.user, s.permission])))
    setInvites([])
    setQuery('')
    setOpen(true)
  }

  useEffect(() => {
    if (openRequest) openDialog()
  }, [openRequest]) // eslint-disable-line react-hooks/exhaustive-deps

  const q = toAscii(query.trim()).toLocaleLowerCase()
  const qDigits = q.replace(/[\s\-+()]/g, '')
  const asMobile = normalizeIranMobile(query)
  const shown = useMemo(() => {
    const list = q
      ? colleagues.filter(
          (p) =>
            (p.name ?? '').toLocaleLowerCase().includes(q) ||
            (/^\d+$/.test(qDigits) &&
              (p.mobile.includes(qDigits) || localMobile(p.mobile).includes(qDigits))),
        )
      : colleagues
    // People already shared with come first.
    return [...list].sort(
      (a, b) =>
        Number(Boolean(choice[b.id] && choice[b.id] !== 'none')) -
        Number(Boolean(choice[a.id] && choice[a.id] !== 'none')),
    )
  }, [colleagues, q, qDigits]) // eslint-disable-line react-hooks/exhaustive-deps
  const known = asMobile ? colleagues.find((p) => p.mobile === asMobile) : undefined
  const canInvite = Boolean(asMobile && !known && !invites.some((i) => i.mobile === asMobile))

  const invite = () => {
    if (!asMobile) return
    setInvites((list) => [...list, { mobile: asMobile, permission: 'view' }])
    setQuery('')
  }

  const save = () =>
    start(async () => {
      const rows = Object.entries(choice)
        .filter(([, c]) => c !== 'none')
        .map(([user, permission]) => ({
          permission: permission as SharePermission,
          user: Number(user),
        }))
      const result = await setShares(collection, id, rows, invites)
      if (result.error) return void toast.error(result.error)
      toast.success(t('share.saved'))
      setOpen(false)
      if (onSaved) {
        onSaved(result.rows ?? rows)
        // New people (invited by number) join the list the page knows.
        if (result.people?.length) router.refresh()
      } else router.refresh()
    })

  const count = shares.length
  const dirty = invites.length > 0 || colleagues.length > 0 || shares.length > 0
  return (
    <>
      {trigger ? (
        trigger(openDialog)
      ) : (
        <button
          aria-label={t('share.action')}
          className={cn(
            compact &&
              cn(
                'grid size-9 min-h-0 place-items-center px-0',
                count
                  ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 hover:text-emerald-600 dark:text-emerald-300'
                  : '',
              ),
            'inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
            className,
          )}
          onClick={openDialog}
          title={
            compact
              ? count
                ? t('share.count', { count: digits(String(count)) })
                : t('share.action')
              : undefined
          }
          type="button"
        >
          <Users aria-hidden className={compact ? 'size-4' : 'size-3.5'} />
          {!compact &&
            (count ? t('share.count', { count: digits(String(count)) }) : t('share.action'))}
        </button>
      )}
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('share.title', { title })}</DialogTitle>
            <DialogDescription>{t('share.hint')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <label className="flex h-10 items-center gap-2 rounded-lg border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring/40">
              <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <input
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                inputMode="search"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canInvite) {
                    e.preventDefault()
                    invite()
                  }
                }}
                placeholder={t('share.search')}
                value={query}
              />
            </label>
            {canInvite && (
              <button
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-2 text-start text-sm hover:bg-primary/10"
                onClick={invite}
                type="button"
              >
                <span className="grid size-8 place-items-center rounded-full bg-primary/15 text-primary">
                  <UserPlus aria-hidden className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {t('share.inviteMobile', { mobile: digits(localMobile(asMobile!)) })}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t('share.inviteHint')}
                  </span>
                </span>
              </button>
            )}
            {query.trim() && /^[\d۰-۹٠-٩\s+\-()]{4,}$/.test(query.trim()) && !asMobile && (
              <p className="px-1 text-xs text-muted-foreground">{t('share.typeFullMobile')}</p>
            )}
          </div>

          <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
            {invites.map((inv) => (
              <li className="flex items-center gap-3 rounded-xl bg-primary/5 p-2" key={inv.mobile}>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                  <UserPlus aria-hidden className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <bdi className="block text-sm font-medium tabular-nums" dir="ltr">
                    {digits(localMobile(inv.mobile))}
                  </bdi>
                  <span className="block text-xs text-muted-foreground">{t('share.invited')}</span>
                </span>
                <PermissionSelect
                  onChange={(c) =>
                    setInvites((list) =>
                      list.map((i) =>
                        i.mobile === inv.mobile ? { ...i, permission: c as SharePermission } : i,
                      ),
                    )
                  }
                  value={inv.permission}
                  withNone={false}
                />
                <button
                  aria-label={t('share.remove')}
                  className="grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => setInvites((list) => list.filter((i) => i.mobile !== inv.mobile))}
                  type="button"
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
            {shown.map((person) => (
              <li
                className="flex items-center gap-3 rounded-xl p-2 hover:bg-muted/60"
                key={person.id}
              >
                <Avatar
                  className="size-8"
                  id={person.id}
                  name={person.name}
                  src={person.avatarUrl}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {person.name || t('team.noName')}
                  </span>
                  <bdi className="block text-xs text-muted-foreground tabular-nums" dir="ltr">
                    {digits(localMobile(person.mobile))}
                  </bdi>
                </span>
                <PermissionSelect
                  onChange={(c) => setChoice((v) => ({ ...v, [person.id]: c }))}
                  value={choice[person.id] ?? 'none'}
                />
              </li>
            ))}
          </ul>
          {!shown.length && !invites.length && (
            <p className="text-sm text-muted-foreground">
              {t(q ? 'share.noMatch' : 'share.noColleagues')}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)} type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
            <Button disabled={pending || !dirty} onClick={save} type="button">
              {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t('common.save')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
