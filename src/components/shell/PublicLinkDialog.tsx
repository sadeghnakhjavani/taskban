'use client'

import { Check, Copy, Globe, Link2Off, Loader2, Mail, MessageCircle, MessageSquare, Phone, RefreshCw, Send, Share2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export type PublicLinkAction = 'off' | 'on' | 'renew'

const WhatsApp: React.FC<{ className?: string }> = ({ className }) => (
  <span className={cn('relative grid place-items-center', className)}>
    <MessageCircle aria-hidden className="size-full" />
    <Phone aria-hidden className="absolute size-[45%] fill-current" />
  </span>
)

const XLogo: React.FC<{ className?: string }> = ({ className }) => (
  <svg aria-hidden className={className} fill="currentColor" viewBox="0 0 24 24">
    <path d="M18.9 2h3.3l-7.2 8.3L23.5 22h-6.6l-5.2-6.8L5.7 22H2.4l7.7-8.8L2 2h6.8l4.7 6.2zm-1.2 18h1.8L7.8 3.9h-2z" />
  </svg>
)

const TARGETS = [
  { className: 'bg-[#229ED9]', href: (url: string, text: string) => `https://t.me/share/url?url=${url}&text=${text}`, icon: Send, key: 'publicLink.telegram' },
  { className: 'bg-[#1faf54]', href: (url: string, text: string) => `https://wa.me/?text=${text}%0A${url}`, icon: WhatsApp, key: 'publicLink.whatsapp' },
  { className: 'bg-[#c2410c]', href: (url: string, text: string) => `mailto:?subject=${text}&body=${text}%0A${url}`, icon: Mail, key: 'publicLink.email' },
  { className: 'bg-[#6d28d9]', href: (url: string, text: string) => `sms:?&body=${text}%0A${url}`, icon: MessageSquare, key: 'publicLink.sms' },
  { className: 'bg-black ring-1 ring-white/20', href: (url: string, text: string) => `https://x.com/intent/post?url=${url}&text=${text}`, icon: XLogo, key: 'publicLink.x' },
] as const

const tile = 'grid size-11 place-items-center rounded-full transition-transform group-hover:-translate-y-0.5'
const target = 'group flex w-14 cursor-pointer flex-col items-center gap-1.5 rounded-xl text-[0.7rem] text-muted-foreground hover:text-foreground'

/** Ways to send a link on: messengers, email, SMS and, where the device has one, its share sheet. */
export const ShareTargets: React.FC<{ title: string; url: string }> = ({ title, url }) => {
  const { t } = useI18n()
  const [native, setNative] = useState(false)
  useEffect(() => setNative(typeof navigator.share === 'function'), [])
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {TARGETS.map(({ className, href, icon: Icon, key }) => (
        <a className={target} href={href(encodeURIComponent(url), encodeURIComponent(title))} key={key} rel="noopener noreferrer" target="_blank">
          <span className={cn(tile, 'text-white', className)}>
            <Icon aria-hidden className="size-5" />
          </span>
          {t(key)}
        </a>
      ))}
      {native && (
        // Closing the share sheet without picking rejects; nothing to report.
        <button className={target} onClick={() => void navigator.share({ title, url }).catch(() => undefined)} type="button">
          <span className={cn(tile, 'bg-muted text-foreground')}>
            <Share2 aria-hidden className="size-5" />
          </span>
          {t('publicLink.more')}
        </button>
      )}
    </div>
  )
}

/**
 * A public, read-only link for anything (a meeting, a note, …): turn it on, copy or send it, replace
 * it or turn it off. The caller owns the link; `onAction` changes it and answers with an error to show.
 */
export const PublicLinkDialog: React.FC<{
  canManage: boolean
  description: string
  notAllowed: string
  offHint: string
  onAction: (action: PublicLinkAction) => Promise<{ error?: string }> // eslint-disable-line no-unused-vars
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  /** Goes along with the link when it is sent on. */
  shareTitle: string
  title: string
  url: null | string
}> = ({ canManage, description, notAllowed, offHint, onAction, onOpenChange, open, shareTitle, title, url }) => {
  const { dir, t } = useI18n()
  const [busy, setBusy] = useState<null | PublicLinkAction>(null)
  const [copied, setCopied] = useState(false)

  const run = async (action: PublicLinkAction) => {
    setBusy(action)
    const result = await onAction(action).catch(() => ({ error: t('common.error') }))
    setBusy(null)
    if (result.error) return toast.error(result.error)
    toast.success(t(action === 'off' ? 'publicLink.offDone' : action === 'renew' ? 'publicLink.renewed' : 'publicLink.onDone'))
  }
  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error(t('common.error'))
    }
  }

  return (
    <Dialog onOpenChange={(v) => !busy && onOpenChange(v)} open={open}>
      <DialogContent
        className="rounded-3xl outline-none sm:max-w-md"
        dir={dir}
        // Focus the window itself: landing on the link field would open with the link selected.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement).focus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-start">{title}</DialogTitle>
          <DialogDescription className="text-start leading-7">{description}</DialogDescription>
        </DialogHeader>

        <div
          className={cn(
            'flex items-center gap-3 rounded-2xl border p-3 transition-colors',
            url ? 'border-emerald-500/30 bg-emerald-500/5' : 'bg-muted/40',
          )}
        >
          <span
            className={cn(
              'grid size-10 shrink-0 place-items-center rounded-xl transition-colors',
              url ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-muted text-muted-foreground',
            )}
          >
            <Globe aria-hidden className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{t(url ? 'publicLink.on' : 'publicLink.off')}</span>
            <span className="block text-xs text-muted-foreground">{url ? t('publicLink.onHint') : offHint}</span>
          </span>
          {canManage && !url && (
            <Button className="h-10 rounded-xl" disabled={busy !== null} onClick={() => void run('on')} type="button">
              {busy === 'on' && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t('publicLink.make')}
            </Button>
          )}
        </div>

        {url && (
          <div className="tb-rise flex min-w-0 flex-col gap-3">
            <div className="flex gap-2">
              <Input className="h-11 rounded-xl font-mono text-xs" dir="ltr" onFocus={(e) => e.target.select()} readOnly value={url} />
              <Button aria-label={t('publicLink.copy')} className="h-11 rounded-xl" onClick={() => void copy()} type="button">
                {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
                {t(copied ? 'publicLink.copied' : 'publicLink.copy')}
              </Button>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <Button className="h-10 rounded-xl" disabled={busy !== null} onClick={() => void run('renew')} type="button" variant="outline">
                  {busy === 'renew' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />}
                  {t('publicLink.renew')}
                </Button>
                <Button className="h-10 rounded-xl text-destructive" disabled={busy !== null} onClick={() => void run('off')} type="button" variant="ghost">
                  {busy === 'off' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Link2Off aria-hidden className="size-4" />}
                  {t('publicLink.stop')}
                </Button>
              </div>
            )}
          </div>
        )}
        {!canManage && <p className="text-xs leading-6 text-muted-foreground">{notAllowed}</p>}
        {url && (
          <div className="tb-rise border-t pt-4">
            <ShareTargets title={shareTitle} url={url} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
