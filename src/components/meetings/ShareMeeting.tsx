'use client'

import { Share2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'

import { setMeetingShare } from '@/app/(app)/meetingActions'
import { PublicLinkDialog } from '@/components/shell/PublicLinkDialog'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/providers/I18n'

/**
 * The meeting's public, read-only link: anyone with it sees the meeting without signing in.
 * The creator and the workspace owner turn it on or off, or replace it (the old one stops working).
 */
export const ShareMeeting: React.FC<{ canShare: boolean; meetingId: number; meetingTitle: string; token: null | string }> = ({
  canShare,
  meetingId,
  meetingTitle,
  token: initial,
}) => {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState(initial)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  useEffect(() => setToken(initial), [initial])

  return (
    <>
      <Button className="relative h-10 rounded-xl" onClick={() => setOpen(true)} type="button" variant="outline">
        <Share2 aria-hidden className="size-4" />
        {t('meetings.share')}
        {token && <span aria-hidden className="tb-online absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />}
      </Button>
      <PublicLinkDialog
        canManage={canShare}
        description={t('meetings.share.body')}
        notAllowed={t('meetings.share.notAllowed')}
        offHint={t('meetings.share.offHint')}
        onAction={async (action) => {
          const result = await setMeetingShare(meetingId, action)
          if ('error' in result && result.error) return { error: result.error }
          setToken('token' in result ? (result.token ?? null) : null)
          return {}
        }}
        onOpenChange={setOpen}
        open={open}
        shareTitle={meetingTitle}
        title={t('meetings.share.title')}
        url={token ? `${origin}/m/${token}` : null}
      />
    </>
  )
}
