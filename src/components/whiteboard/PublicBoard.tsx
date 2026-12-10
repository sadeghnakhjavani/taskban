'use client'

import { Globe } from 'lucide-react'
import React, { useCallback, useMemo, useState } from 'react'

import { BrandMark } from '@/components/shell/BrandMark'
import type { SceneElement } from '@/lib/whiteboard'
import { useI18n } from '@/providers/I18n'

import { Presence } from './BoardView'
import { WhiteboardEditor, type EditorPresence } from './WhiteboardEditor'

/** The public, view-only page of a board (`/w/<token>`): the board live, and who's looking. */
export const PublicBoard: React.FC<{ color: string; initialElements: SceneElement[]; title: string; token: string }> = ({
  color,
  initialElements,
  title,
  token,
}) => {
  const { dir, t } = useI18n()
  const [presence, setPresence] = useState<EditorPresence | null>(null)
  const board = useMemo(() => ({ token }), [token])
  const onPresence = useCallback((p: EditorPresence) => setPresence(p), [])
  const gone = presence?.status === 'gone'

  return (
    <div className="flex h-dvh flex-col bg-background" dir={dir}>
      <header className="flex min-h-14 items-center gap-3 border-b px-3 sm:px-4">
        <BrandMark className="size-8" />
        <h1 className="min-w-0 flex-1 truncate font-bold" dir="auto">
          {title}
        </h1>
        <span className="hidden items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700 sm:inline-flex dark:text-emerald-300">
          <Globe aria-hidden className="size-3.5" />
          {t('whiteboard.public.badge')}
        </span>
        <Presence presence={presence} />
      </header>
      {gone ? (
        <p className="grid flex-1 place-items-center p-6 text-center text-muted-foreground">{t('whiteboard.public.gone')}</p>
      ) : (
        <div className="relative min-h-0 flex-1">
          <WhiteboardEditor board={board} initialColor={color} initialElements={initialElements} initialRole="view" onPresence={onPresence} />
        </div>
      )}
      <footer className="border-t py-2 text-center text-xs text-muted-foreground">{t('meetings.public.footer')}</footer>
    </div>
  )
}
