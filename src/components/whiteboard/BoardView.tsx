'use client'

import { ArrowLeft, ArrowRight, Download, Eye, Link2, TriangleAlert, Users } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'

import type { ShareRow } from '@/app/(app)/shareActions'
import { renameWhiteboard } from '@/app/(app)/whiteboardActions'
import { Avatar } from '@/components/shell/Avatar'
import { ShareButton } from '@/components/shell/ShareDialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { WhiteboardLinkDialog } from '@/components/whiteboard/WhiteboardLinkDialog'
import type { Colleague } from '@/lib/workspace'
import type { SceneElement } from '@/lib/whiteboard'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { useHistoryLayer } from '@/utilities/useHistoryLayer'

import { WhiteboardEditor, type BoardRef, type EditorPresence } from './WhiteboardEditor'

/** The longest the back button waits for a save before warning. */
const SAVE_WAIT = 20_000
/** Longer than `useHistoryLayer` takes to drop a closed layer's entry. */
const LAYER_WAIT = 500

/** Who's on the board right now (one avatar per person, however many tabs). */
export const Presence: React.FC<{ presence: EditorPresence | null }> = ({ presence }) => {
  const { digits, t } = useI18n()
  if (!presence) return null
  const people = new Map<string, EditorPresence['members'][number]>()
  for (const m of presence.members) if (!people.has(m.userId)) people.set(m.userId, m)
  const list = [...people.values()]
  const shown = list.slice(0, 4)
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          'size-2 rounded-full',
          presence.status === 'open' ? 'tb-online bg-success' : presence.status === 'connecting' ? 'bg-warning' : 'bg-muted-foreground/40',
        )}
        title={t(`whiteboard.live.${presence.status}`)}
      />
      <div className="flex -space-x-2 rtl:space-x-reverse">
        {shown.map((m, i, all) => (
          <span className="rounded-full ring-2" key={m.userId} style={{ ['--tw-ring-color' as string]: m.color }} title={m.name}>
            <Avatar className="size-7" id={m.userId} name={m.name} src={m.avatar} tone={[i, all.length]} />
          </span>
        ))}
        {list.length > shown.length && (
          <span className="grid size-7 place-items-center rounded-full bg-muted text-[0.7rem] font-semibold ring-2 ring-background">
            +{digits(String(list.length - shown.length))}
          </span>
        )}
      </div>
    </div>
  )
}

/** A board in the app, full screen: one floating toolbar (back, name, who's here, share, tools) over the canvas. */
export const BoardView: React.FC<{
  colleagues: Colleague[]
  color: string
  id: number
  initialElements: SceneElement[]
  isOwner: boolean
  role: 'edit' | 'view'
  shares: ShareRow[]
  shareToken: null | string
  title: string
}> = ({ colleagues, color, id, initialElements, isOwner, role, shares: initialShares, shareToken, title: initialTitle }) => {
  const { dir, t } = useI18n()
  const [title, setTitle] = useState(initialTitle)
  const savedTitle = React.useRef(initialTitle)
  const rename = async () => {
    const next = title.trim()
    if (!next || next === savedTitle.current) return setTitle(savedTitle.current)
    const result = await renameWhiteboard(id, next).catch(() => ({ error: t('common.error') }))
    if (result.error) {
      toast.error(result.error)
      return setTitle(savedTitle.current)
    }
    savedTitle.current = next
  }
  const [presence, setPresence] = useState<EditorPresence | null>(null)
  const [shares, setShares] = useState(initialShares)
  const [linkOpen, setLinkOpen] = useState(false)
  const [token, setToken] = useState(shareToken)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  const board = React.useMemo<BoardRef>(() => ({ id }), [id])
  const onPresence = useCallback((p: EditorPresence) => setPresence(p), [])
  const liveRole = presence?.self?.role ?? role
  const router = useRouter()
  const [leaving, setLeaving] = useState(false)
  const [warn, setWarn] = useState(false)
  const [closed, setClosed] = useState(false)
  const leave = async () => {
    setWarn(false)
    setLeaving(true)
    if (isOwner) await rename()
    // The board's history entry comes off first; navigating before that lands would be undone.
    setClosed(true)
    await new Promise((done) => setTimeout(done, LAYER_WAIT))
    router.push('/whiteboards')
  }
  /** Saves first; if the work could not be stored, stays and says so. */
  const back = async () => {
    setLeaving(true)
    const stored = await Promise.race([
      presence?.flush().catch(() => false) ?? true,
      new Promise<false>((done) => setTimeout(() => done(false), SAVE_WAIT)),
    ])
    if (stored) return leave()
    setLeaving(false)
    setWarn(true)
  }

  const saving = presence?.saving ?? 'saved'
  // Stays set through retries, until a save gets through.
  const [unsaved, setUnsaved] = useState(false)
  useEffect(() => {
    if (saving === 'error') setUnsaved(true)
    if (saving === 'saved') setUnsaved(false)
  }, [saving])
  // The browser's Back (and the phone's back gesture) saves like the back button, so it warns too.
  useHistoryLayer('tbBoard', liveRole === 'edit' && !closed, () => void back())
  const btn = 'relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-muted'

  // Link and share: in the bar on wide screens, behind the ⋮ menu on phones.
  const actions = (
    <>
          <button aria-label={t('whiteboard.link.title')} className={btn} onClick={() => setLinkOpen(true)} title={t('whiteboard.link.title')} type="button">
            <Link2 aria-hidden className="size-[18px]" />
            {token && <span aria-hidden className="absolute end-1 top-1 size-2 rounded-full bg-success ring-2 ring-popover" />}
          </button>
          <ShareButton
            collection="whiteboards"
            colleagues={colleagues}
            id={id}
            onSaved={setShares}
            shares={shares}
            title={title}
            trigger={(open) => (
              <button aria-label={t('share.action')} className={btn} onClick={open} title={t('share.action')} type="button">
                <Users aria-hidden className="size-[18px]" />
              </button>
            )}
          />
    </>
  )

  const bar = (
    <>
      <button
        aria-label={t('whiteboard.back')}
        className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-primary text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-60"
        disabled={leaving}
        onClick={back}
        title={liveRole === 'edit' ? `${t('whiteboard.back')} — ${t(`whiteboard.save.${saving === 'dirty' ? 'saving' : saving}`)}` : t('whiteboard.back')}
        type="button"
      >
        {dir === 'rtl' ? <ArrowRight aria-hidden className="size-[18px]" /> : <ArrowLeft aria-hidden className="size-[18px]" />}
        {/* Autosave state, as a dot on the button: amber saving, red failed. */}
        {saving !== 'saved' && (
          <span aria-hidden className={cn('absolute -end-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-popover', saving === 'error' ? 'bg-destructive' : 'animate-pulse bg-warning')} />
        )}
      </button>
      <span className="sr-only" role="status">
        {liveRole === 'edit' ? t(`whiteboard.save.${saving === 'dirty' ? 'saving' : saving}`) : ''}
      </span>
      <input
        aria-label={t('whiteboard.titleLabel')}
        className="h-9 w-36 min-w-0 rounded-lg bg-transparent px-2 text-sm font-semibold outline-none enabled:hover:bg-muted enabled:focus:bg-muted max-sm:hidden sm:w-44"
        dir="auto"
        disabled={!isOwner}
        maxLength={120}
        onBlur={() => void rename()}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        title={title}
        value={title}
      />
      {unsaved && (
        <button
          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-destructive/10 px-2 py-1 text-xs font-semibold whitespace-nowrap text-destructive hover:bg-muted"
          onClick={() => setWarn(true)}
          type="button"
        >
          <TriangleAlert aria-hidden className="size-3.5" />
          <span className="max-sm:sr-only">{t('whiteboard.save.error')}</span>
        </button>
      )}
      {liveRole === 'view' && (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          <Eye aria-hidden className="size-3.5" />
          {t('whiteboard.viewOnly')}
        </span>
      )}
      <span className="px-1 max-sm:hidden">
        <Presence presence={presence} />
      </span>
      {isOwner && (
        <span className="contents max-sm:hidden">{actions}</span>
      )}
    </>
  )

  const more = isOwner ? actions : null
  return (
    // Full screen over the whole app, like a handwritten note: the back button saves and leaves.
    <div aria-label={title} aria-modal className="fixed inset-0 z-40 flex flex-col bg-background" dir={dir} role="dialog">
      <div className="relative min-h-0 flex-1">
        <WhiteboardEditor bar={bar} board={board} initialColor={color} initialElements={initialElements} initialRole={role} more={more} onPresence={onPresence} />
      </div>
      <Dialog onOpenChange={setWarn} open={warn}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('whiteboard.unsaved.title')}</DialogTitle>
            <DialogDescription>{t('whiteboard.unsaved.body')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-wrap">
            <Button onClick={() => void leave()} variant="ghost">
              {t('whiteboard.unsaved.leave')}
            </Button>
            <Button
              onClick={() => {
                setWarn(false)
                void back()
              }}
              variant="outline"
            >
              {t('whiteboard.unsaved.retry')}
            </Button>
            <Button onClick={() => void presence?.exportBackup(title).catch(() => toast.error(t('common.error')))}>
              <Download aria-hidden className="size-4" />
              {t('whiteboard.unsaved.export')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {isOwner && (
        <WhiteboardLinkDialog id={id} onOpenChange={setLinkOpen} onToken={setToken} open={linkOpen} title={title} token={token} />
      )}
    </div>
  )
}
