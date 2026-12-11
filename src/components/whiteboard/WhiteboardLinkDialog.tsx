'use client'

import React, { useEffect, useState } from 'react'

import { setWhiteboardLink } from '@/app/(app)/whiteboardActions'
import { PublicLinkDialog } from '@/components/shell/PublicLinkDialog'
import { useI18n } from '@/providers/I18n'

/** The owner's view-only public link of a board; `onToken` gets the new token after a change. */
export const WhiteboardLinkDialog: React.FC<{
  id: number
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  onToken: (token: null | string) => void // eslint-disable-line no-unused-vars
  open: boolean
  title: string
  token: null | string
}> = ({ id, onOpenChange, onToken, open, title, token }) => {
  const { t } = useI18n()
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  return (
    <PublicLinkDialog
      canManage
      description={t('whiteboard.link.body')}
      notAllowed={t('whiteboard.link.notAllowed')}
      offHint={t('whiteboard.link.offHint')}
      onAction={async (action) => {
        const result = await setWhiteboardLink(id, action)
        if (result.error) return { error: result.error }
        onToken(result.token ?? null)
        return {}
      }}
      onOpenChange={onOpenChange}
      open={open}
      shareTitle={title}
      title={t('whiteboard.link.title')}
      url={token ? `${origin}/w/${token}` : null}
    />
  )
}
