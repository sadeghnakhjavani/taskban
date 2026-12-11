'use client'

import { Copy } from 'lucide-react'
import React from 'react'
import { toast } from 'sonner'

import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/** Copies a public link (`path` on this site); grey and idle while there is no link (`null`), green once there is. */
export const CopyLinkButton: React.FC<{ path: null | string }> = ({ path }) => {
  const { t } = useI18n()
  return (
    <button
      aria-label={t('list.copyLink')}
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-lg transition-colors',
        path
          ? 'cursor-pointer bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-300'
          : 'cursor-default text-muted-foreground/40',
      )}
      disabled={!path}
      onClick={() =>
        path &&
        navigator.clipboard
          .writeText(`${window.location.origin}${path}`)
          .then(() => toast.success(t('list.linkCopied')))
          .catch(() => toast.error(t('common.error')))
      }
      title={t('list.copyLink')}
      type="button"
    >
      <Copy aria-hidden className="size-4" />
    </button>
  )
}
