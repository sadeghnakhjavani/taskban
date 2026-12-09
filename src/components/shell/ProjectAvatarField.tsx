'use client'

import { ImageUp, Loader2, X } from 'lucide-react'
import React, { useState } from 'react'
import { toast } from 'sonner'

import { uploadMedia } from '@/components/board/mediaUpload'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/providers/I18n'

import { ProjectAvatar } from './ProjectAvatar'

/** `id`: the media chosen (null: none); `url` is only for the preview. */
export type AvatarValue = { id?: null | number; url: null | string }

/* eslint-disable no-unused-vars */
/** Picks a project's picture; it is uploaded at once and saved with the form. */
export const ProjectAvatarField: React.FC<{
  color: string
  name: string
  onChange: (value: AvatarValue) => void
  onUploading: (uploading: boolean) => void
  value: AvatarValue
}> = ({ color, name, onChange, onUploading, value }) => {
  /* eslint-enable no-unused-vars */
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)

  const pick = async (file: File) => {
    setBusy(true)
    onUploading(true)
    try {
      const { attachment } = await uploadMedia(file, 'avatar', () => t('common.error'))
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
      <span className="text-sm font-medium text-foreground/80">{t('project.avatar')}</span>
      <div className="flex items-center gap-3">
        <ProjectAvatar className="size-14 rounded-2xl text-lg" color={color} name={name || '?'} src={value.url} />
        <Button asChild className="h-10 rounded-xl" variant="outline">
          <label className="cursor-pointer">
            {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <ImageUp aria-hidden className="size-4" />}
            {t('project.avatar.pick')}
            <input
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void pick(file)
              }}
              type="file"
            />
          </label>
        </Button>
        {value.url && (
          <Button
            className="h-10 rounded-xl text-muted-foreground"
            onClick={() => onChange({ id: null, url: null })}
            type="button"
            variant="ghost"
          >
            <X aria-hidden className="size-4" />
            {t('workspace.removeImage')}
          </Button>
        )}
      </div>
    </div>
  )
}
