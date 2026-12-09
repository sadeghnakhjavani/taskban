'use client'

import { ImageUp, Loader2, Trash2 } from 'lucide-react'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { uploadMedia } from '@/components/board/mediaUpload'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/providers/I18n'

/** `id`: the media chosen (null: none, undefined: unchanged); `url` is only for the preview. */
export type LogoValue = { id?: null | number; url: null | string }

/* eslint-disable no-unused-vars */
/** The workspace logo: a tile that picks an image (uploaded at once, saved with the form). */
export const WorkspaceLogoField: React.FC<{
  disabled?: boolean
  onChange: (value: LogoValue) => void
  onUploading: (uploading: boolean) => void
  value: LogoValue
}> = ({ disabled, onChange, onUploading, value }) => {
  /* eslint-enable no-unused-vars */
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)

  const pick = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) return void toast.error(t('workspace.imageInvalid'))
    setBusy(true)
    onUploading(true)
    try {
      const { attachment } = await uploadMedia(file, 'logo', () => t('workspace.imageInvalid'))
      onChange({ id: attachment.id, url: attachment.url })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
      onUploading(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-foreground/80">{t('workspace.logo')}</span>
      <div className="flex items-center gap-4">
        <label className="group relative grid size-20 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-2xl border border-dashed bg-muted/40 transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary has-[:disabled]:cursor-default">
          {busy ? (
            <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
          ) : value.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="" className="size-full bg-white object-contain p-1.5" src={value.url} />
          ) : (
            <ImageUp aria-hidden className="size-6 text-muted-foreground group-hover:text-primary" />
          )}
          <input
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            aria-label={t('workspace.logo.pick')}
            className="sr-only"
            disabled={disabled || busy}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void pick(file)
            }}
            type="file"
          />
        </label>
        <div className="flex min-w-0 flex-col items-start gap-2">
          <p className="text-xs leading-5 text-muted-foreground">{t('workspace.logoHint')}</p>
          {!disabled && (
            <div className="flex flex-wrap gap-2">
              <Button asChild className="h-9 rounded-xl" size="sm" variant="outline">
                <label className="cursor-pointer">
                  <ImageUp aria-hidden className="size-4" />
                  {t('workspace.logo.pick')}
                  <input
                    accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                    className="sr-only"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) void pick(file)
                    }}
                    tabIndex={-1}
                    type="file"
                  />
                </label>
              </Button>
              {value.url && (
                <Button
                  className="h-9 rounded-xl text-muted-foreground"
                  onClick={() => onChange({ id: null, url: null })}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <Trash2 aria-hidden className="size-4" />
                  {t('workspace.removeImage')}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
