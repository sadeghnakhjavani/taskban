'use client'

import { Link2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'

import { setMindmapLink } from '@/app/(app)/shareActions'
import { useLinkDialog } from '@/hooks/useLinkDialog'
import { CopyLinkButton, ShareIconButton } from '@/components/shell/CopyLinkButton'
import { PublicLinkDialog } from '@/components/shell/PublicLinkDialog'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** The owner's view-only public link of a mind map: an icon button (green while on) and its dialog. */
export const MindmapLinkButton: React.FC<{
  className?: string
  /** Adds the copy icon after the link icon, for this path prefix (e.g. `/mm/`). */
  copyPrefix?: string
  id: number
  title: string
  token: null | string
}> = ({ className, copyPrefix, id, title, token: initial }) => {
  const { t } = useI18n()
  const [open, setOpen] = useLinkDialog(`mindmap:${id}`)
  const [token, setToken] = useState(initial)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  useEffect(() => setToken(initial), [initial])
  return (
    <>
      {copyPrefix && token ? (
        <>
          <CopyLinkButton path={`${copyPrefix}${token}`} />
          <ShareIconButton onClick={() => setOpen(true)} />
        </>
      ) : (
        <button
          aria-label={t('mindmaps.link.title')}
          className={cn(
            'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors',
            token && !copyPrefix
              ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-300'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            className,
          )}
          onClick={() => setOpen(true)}
          title={t('mindmaps.link.title')}
          type="button"
        >
          <Link2 aria-hidden className="size-4" />
        </button>
      )}
      <PublicLinkDialog
        canManage
        description={t('mindmaps.link.body')}
        notAllowed={t('mindmaps.link.notAllowed')}
        offHint={t('mindmaps.link.offHint')}
        onAction={async (action) => {
          const result = await setMindmapLink(id, action)
          if (result.error) return { error: result.error }
          setToken(result.token ?? null)
          return {}
        }}
        onOpenChange={setOpen}
        open={open}
        shareTitle={title}
        title={t('mindmaps.link.title')}
        url={token ? `${origin}/mm/${token}` : null}
      />
    </>
  )
}
