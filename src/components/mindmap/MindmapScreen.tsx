'use client'

import { ArrowLeft, ArrowRight, Eye, Trash2, Users } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { setPersonalTrashed } from '@/app/(app)/personalTrashActions'
import { renameMindmap, saveMindmap, type ShareRow } from '@/app/(app)/shareActions'
import { MindmapLinkButton } from './MindmapLink'
import { ShareButton } from '@/components/shell/ShareDialog'
import type { MindMapDoc } from '@/lib/mindmapDoc'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import type { MindMapHandle } from './MindMapEditor'

// The library touches `window`/`document` at import time, so it must never render on the server.
const MindMapEditor = dynamic(() => import('./MindMapEditor').then((m) => m.MindMapEditor), {
  ssr: false,
  loading: () => <div className="size-full animate-pulse bg-muted" />,
})

const AUTOSAVE_MS = 1500
const btn =
  'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-muted'

/** A mind map over the whole app, saving as you go; the back button saves and leaves. */
export const MindmapScreen: React.FC<{
  canEdit: boolean
  colleagues: Colleague[]
  doc: MindMapDoc
  /** The list already has a cover for this map. */
  hasPreview: boolean
  id: number
  isOwner: boolean
  shareToken: null | string
  shares: ShareRow[]
  title: string
  version: number
}> = ({
  canEdit,
  colleagues,
  doc,
  hasPreview,
  id,
  isOwner,
  shareToken,
  shares: initialShares,
  title: initialTitle,
  version,
}) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const editor = useRef<MindMapHandle>(null)
  const versionRef = useRef(version)
  // Changes made so far, and how many of them are saved.
  const changes = useRef(0)
  const saved = useRef(0)
  const timer = useRef(0)
  // Saves run one at a time: each one starts from the version the previous one returned.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true))
  const [state, setState] = useState<'error' | 'saved' | 'saving'>('saved')
  const [leaving, setLeaving] = useState(false)
  const [title, setTitle] = useState(initialTitle)
  const savedTitle = useRef(initialTitle)
  const [shares, setShares] = useState(initialShares)

  const save = useCallback(
    (commit: boolean) => {
      window.clearTimeout(timer.current)
      const run = async () => {
        if (changes.current === saved.current && !editor.current?.isEditing()) return true
        const current = await editor.current?.getDoc(commit)
        if (!current) return false
        const count = changes.current
        const preview = await editor.current?.getPreview()
        const result = await saveMindmap(id, versionRef.current, current, preview).catch(() => ({
          error: t('common.error'),
          version: undefined,
        }))
        if (result.error || !result.version) {
          toast.error(result.error ?? t('common.error'), { id: 'mindmap-save' })
          setState('error')
          return false
        }
        versionRef.current = result.version
        saved.current = count
        setState(changes.current === count ? 'saved' : 'saving')
        return true
      }
      queue.current = queue.current.then(run, run)
      return queue.current
    },
    [id, t],
  )

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      // Never cut off a name being typed; try again once it is done.
      if (editor.current?.isEditing()) schedule()
      else void save(false)
    }, AUTOSAVE_MS)
  }, [save])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  // A map saved before covers existed gets its cover the first time an editor opens it.
  useEffect(() => {
    if (!canEdit || hasPreview) return
    const id = window.setTimeout(() => {
      changes.current += 1
      setState('saving')
      schedule()
    }, 1500)
    return () => window.clearTimeout(id)
  }, [canEdit, hasPreview, schedule])

  const onDirty = useCallback(() => {
    if (!canEdit) return
    changes.current += 1
    setState('saving')
    schedule()
  }, [canEdit, schedule])

  const rename = async () => {
    const next = title.trim()
    if (!next || next === savedTitle.current) return setTitle(savedTitle.current)
    const result = await renameMindmap(id, next).catch(() => ({ error: t('common.error') }))
    if (result.error) {
      toast.error(result.error)
      return setTitle(savedTitle.current)
    }
    savedTitle.current = next
  }

  // Going back keeps the work: save first, and only leave unsaved if the user says so.
  const back = async () => {
    setLeaving(true)
    if (canEdit && !(await save(true)) && !window.confirm(t('mindmaps.leaveUnsaved'))) {
      return setLeaving(false)
    }
    if (isOwner) await rename()
    router.push('/mindmaps')
  }

  const remove = async () => {
    setLeaving(true)
    window.clearTimeout(timer.current)
    const result = await setPersonalTrashed('mindmaps', id, true)
    if (result.error) {
      toast.error(result.error)
      return setLeaving(false)
    }
    toast(t('list.trash.moved'), {
      action: {
        label: t('keep.undo'),
        onClick: () => void setPersonalTrashed('mindmaps', id, false).then(() => router.refresh()),
      },
      duration: 6000,
    })
    router.push('/mindmaps')
  }

  useEffect(() => {
    if (!canEdit) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyS') return
      e.preventDefault()
      void save(true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [canEdit, save])

  useEffect(() => {
    if (state === 'saved') return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state])

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft
  const status = canEdit ? t(`whiteboard.save.${state}`) : ''

  const bar = (
    <>
      <button
        aria-label={t('mindmaps.back')}
        className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-primary text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-60"
        disabled={leaving}
        onClick={back}
        title={status ? `${t('mindmaps.back')} — ${status}` : t('mindmaps.back')}
        type="button"
      >
        <BackIcon aria-hidden className="size-[18px]" />
        {/* Autosave state, as a dot on the button: amber saving, red failed. */}
        {state !== 'saved' && (
          <span
            aria-hidden
            className={cn(
              'absolute -end-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-popover',
              state === 'error' ? 'bg-destructive' : 'animate-pulse bg-amber-400',
            )}
          />
        )}
      </button>
      <span className="sr-only" role="status">
        {status}
      </span>
      <input
        aria-label={t('mindmaps.titleLabel')}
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
      {!canEdit && (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          <Eye aria-hidden className="size-3.5" />
          {t('whiteboard.viewOnly')}
        </span>
      )}
      {isOwner && (
        <ShareButton
          collection="mindmaps"
          colleagues={colleagues}
          id={id}
          onSaved={setShares}
          shares={shares}
          title={title}
          trigger={(open) => (
            <button
              aria-label={t('share.action')}
              className={btn}
              onClick={open}
              title={t('share.action')}
              type="button"
            >
              <Users aria-hidden className="size-[18px]" />
            </button>
          )}
        />
      )}
    </>
  )

  return (
    <div
      aria-label={title}
      aria-modal
      className="fixed inset-0 z-40 bg-background"
      dir={dir}
      role="dialog"
    >
      <MindMapEditor
        bar={bar}
        barEnd={
          isOwner && (
            <>
              <MindmapLinkButton id={id} title={title} token={shareToken} />
              <button
                aria-label={t('list.trash.move')}
                className={cn(btn, 'hover:bg-destructive/10 hover:text-destructive')}
                disabled={leaving}
                onClick={remove}
                title={t('list.trash.move')}
                type="button"
              >
                <Trash2 aria-hidden className="size-[18px]" />
              </button>
            </>
          )
        }
        handleRef={editor}
        initialData={doc.root}
        initialLayout={doc.layout}
        initialTheme={doc.theme}
        name={title}
        onDirty={onDirty}
        readOnly={!canEdit}
      />
    </div>
  )
}
