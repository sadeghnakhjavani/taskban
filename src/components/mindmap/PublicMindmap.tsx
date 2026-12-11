'use client'

import { Globe } from 'lucide-react'
import dynamic from 'next/dynamic'
import React from 'react'

import { BrandMark } from '@/components/shell/BrandMark'
import type { MindMapDoc } from '@/lib/mindmapDoc'
import { useI18n } from '@/providers/I18n'

// The library touches `window`/`document` at import time, so it must never render on the server.
const MindMapEditor = dynamic(() => import('./MindMapEditor').then((m) => m.MindMapEditor), {
  loading: () => <div className="size-full animate-pulse bg-muted" />,
  ssr: false,
})

/** The public, view-only page of a mind map (`/mm/<token>`). */
export const PublicMindmap: React.FC<{ doc: MindMapDoc; title: string }> = ({ doc, title }) => {
  const { dir, t } = useI18n()
  return (
    <div className="fixed inset-0 bg-background" dir={dir}>
      <MindMapEditor
        bar={
          <>
            <BrandMark className="size-8 shrink-0" />
            <h1 className="min-w-0 truncate font-bold" dir="auto">
              {title}
            </h1>
          </>
        }
        barEnd={
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700 dark:text-emerald-300">
            <Globe aria-hidden className="size-3.5" />
            {t('mindmaps.public.badge')}
          </span>
        }
        initialData={doc.root}
        initialLayout={doc.layout}
        initialTheme={doc.theme}
        name={title}
        readOnly
      />
    </div>
  )
}
