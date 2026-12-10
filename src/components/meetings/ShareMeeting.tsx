'use client'

import { Check, Copy, Globe, Link2Off, Loader2, RefreshCw, Share2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { setMeetingShare } from '@/app/(app)/meetingActions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/**
 * The meeting's public, read-only link: anyone with it sees the meeting without signing in.
 * The creator and the workspace owner turn it on or off, or replace it (the old one stops working).
 */
export const ShareMeeting: React.FC<{ canShare: boolean; meetingId: number; token: null | string }> = ({
  canShare,
  meetingId,
  token: initial,
}) => {
  const { dir, t } = useI18n()
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState(initial)
  const [busy, setBusy] = useState<null | 'off' | 'on' | 'renew'>(null)
  const [copied, setCopied] = useState(false)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  useEffect(() => setToken(initial), [initial])
  const url = token ? `${origin}/m/${token}` : ''

  const run = async (action: 'off' | 'on' | 'renew') => {
    setBusy(action)
    const result = await setMeetingShare(meetingId, action).catch(() => ({ error: t('common.error') }))
    setBusy(null)
    if ('error' in result && result.error) return toast.error(result.error)
    const next = 'token' in result ? (result.token ?? null) : null
    setToken(next)
    toast.success(t(action === 'off' ? 'meetings.share.offDone' : action === 'renew' ? 'meetings.share.renewed' : 'meetings.share.onDone'))
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error(t('common.error'))
    }
  }

  return (
    <>
      <Button className="relative h-10 rounded-xl" onClick={() => setOpen(true)} type="button" variant="outline">
        <Share2 aria-hidden className="size-4" />
        {t('meetings.share')}
        {token && <span aria-hidden className="tb-online absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />}
      </Button>
      <Dialog onOpenChange={(v) => !busy && setOpen(v)} open={open}>
        <DialogContent className="rounded-3xl sm:max-w-md" dir={dir}>
          <DialogHeader>
            <DialogTitle className="text-start">{t('meetings.share.title')}</DialogTitle>
            <DialogDescription className="text-start leading-7">{t('meetings.share.body')}</DialogDescription>
          </DialogHeader>

          <div
            className={cn(
              'flex items-center gap-3 rounded-2xl border p-3 transition-colors',
              token ? 'border-emerald-500/30 bg-emerald-500/5' : 'bg-muted/40',
            )}
          >
            <span
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-xl transition-colors',
                token ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-muted text-muted-foreground',
              )}
            >
              <Globe aria-hidden className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t(token ? 'meetings.share.on' : 'meetings.share.off')}</span>
              <span className="block text-xs text-muted-foreground">
                {t(token ? 'meetings.share.onHint' : 'meetings.share.offHint')}
              </span>
            </span>
            {canShare && !token && (
              <Button className="h-10 rounded-xl" disabled={busy !== null} onClick={() => void run('on')} type="button">
                {busy === 'on' && <Loader2 aria-hidden className="size-4 animate-spin" />}
                {t('meetings.share.make')}
              </Button>
            )}
          </div>

          {token && (
            <div className="tb-rise flex flex-col gap-3">
              <div className="flex gap-2">
                <Input className="h-11 rounded-xl font-mono text-xs" dir="ltr" onFocus={(e) => e.target.select()} readOnly value={url} />
                <Button aria-label={t('meetings.share.copy')} className="h-11 rounded-xl" onClick={() => void copy()} type="button">
                  {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
                  {t(copied ? 'meetings.share.copied' : 'meetings.share.copy')}
                </Button>
              </div>
              {canShare && (
                <div className="flex flex-wrap gap-2">
                  <Button className="h-10 rounded-xl" disabled={busy !== null} onClick={() => void run('renew')} type="button" variant="outline">
                    {busy === 'renew' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />}
                    {t('meetings.share.renew')}
                  </Button>
                  <Button className="h-10 rounded-xl text-destructive" disabled={busy !== null} onClick={() => void run('off')} type="button" variant="ghost">
                    {busy === 'off' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Link2Off aria-hidden className="size-4" />}
                    {t('meetings.share.stop')}
                  </Button>
                </div>
              )}
            </div>
          )}
          {!canShare && <p className="text-xs leading-6 text-muted-foreground">{t('meetings.share.notAllowed')}</p>}
        </DialogContent>
      </Dialog>
    </>
  )
}
