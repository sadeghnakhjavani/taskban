'use client'

import { Link2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'

import { setMeetingShare } from '@/app/(app)/meetingActions'
import { useLinkDialog } from '@/hooks/useLinkDialog'
import { CopyLinkButton, ShareIconButton } from '@/components/shell/CopyLinkButton'
import { PublicLinkDialog } from '@/components/shell/PublicLinkDialog'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/**
 * The meeting's public, read-only link: anyone with it sees the meeting without signing in.
 * The creator and the workspace owner turn it on or off, or replace it (the old one stops working).
 */
export const ShareMeeting: React.FC<{
  canShare: boolean
  /** An icon only (green while the link is on), for table rows. */
  compact?: boolean
  /** With `compact`: the copy icon after the link icon (green once there is a link), for this path prefix. */
  copyPrefix?: string
  meetingId: number
  meetingTitle: string
  token: null | string
}> = ({ canShare, compact, copyPrefix, meetingId, meetingTitle, token: initial }) => {
  const { t } = useI18n()
  const [open, setOpen] = useLinkDialog(`meeting:${meetingId}`)
  const [token, setToken] = useState(initial)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  useEffect(() => setToken(initial), [initial])

  return (
    <>
      {compact && copyPrefix && token ? (
        <>
          <CopyLinkButton path={`${copyPrefix}${token}`} />
          <ShareIconButton onClick={() => setOpen(true)} />
        </>
      ) : compact ? (
        <button
          aria-label={t('meetings.share')}
          className={cn(
            'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors',
            token && !copyPrefix
              ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-300'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
          onClick={() => setOpen(true)}
          title={t('meetings.share')}
          type="button"
        >
          <Link2 aria-hidden className="size-4" />
        </button>
      ) : (
        <Button
          className="relative h-10 rounded-xl"
          onClick={() => setOpen(true)}
          type="button"
          variant="outline"
        >
          <Link2 aria-hidden className="size-4" />
          {t('meetings.share')}
          {token && (
            <span
              aria-hidden
              className="tb-online absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-background"
            />
          )}
        </Button>
      )}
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
