'use client'

import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

import {
  prepareOccurrence,
  seriesInfo,
  stopSeries,
  type SeriesInfo,
} from '@/app/(app)/seriesActions'
import { SeriesStrip } from '@/components/board/SeriesStrip'
import { useI18n } from '@/providers/I18n'

const navButton =
  'flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-primary'

/**
 * A repeating meeting's series on its page: the rule and past sessions, and links to the previous
 * and next session. The next one may not exist yet; opening it prepares it (to write its agenda).
 */
export const SeriesNav: React.FC<{ meetingId: number; seriesId: number }> = ({
  meetingId,
  seriesId,
}) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const [info, setInfo] = useState<null | SeriesInfo>(null)
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    let live = true
    void seriesInfo(seriesId).then((value) => live && setInfo(value))
    return () => {
      live = false
    }
  }, [seriesId, meetingId])
  if (!info) return null

  const index = info.history.findIndex((o) => o.id === meetingId)
  const prev = index > 0 ? info.history[index - 1] : undefined
  const next = index >= 0 ? info.history[index + 1] : undefined
  const planned =
    !next && info.active ? info.planned.find((at) => Date.parse(at) > Date.now()) : undefined
  // Reading order: "previous" sits at the start (right in Persian).
  const Back = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Forward = dir === 'rtl' ? ChevronLeft : ChevronRight

  const prepare = async (at: string) => {
    setOpening(true)
    const result = await prepareOccurrence(seriesId, at)
    setOpening(false)
    if (result.error || !result.id) return void toast.error(result.error ?? t('common.error'))
    router.push(`/meetings/${result.id}`)
  }

  return (
    <div className="flex flex-col gap-2">
      <SeriesStrip
        currentId={meetingId}
        info={info}
        onStop={async () => {
          const result = await stopSeries(seriesId)
          if (result.error) return void toast.error(result.error)
          toast.success(t('repeat.series.stopped'))
          setInfo({ ...info, active: false, planned: [] })
        }}
      />
      <nav className="flex items-center justify-between gap-2">
        {prev ? (
          <Link className={navButton} href={`/meetings/${prev.id}`}>
            <Back aria-hidden className="size-4" />
            {t('repeat.series.prev')}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link className={navButton} href={`/meetings/${next.id}`}>
            {t('repeat.series.nextMeeting')}
            <Forward aria-hidden className="size-4" />
          </Link>
        ) : planned ? (
          <button
            className={navButton}
            disabled={opening}
            onClick={() => void prepare(planned)}
            type="button"
          >
            {t('repeat.series.nextMeeting')}
            {opening ? (
              <Loader2 aria-hidden className="size-4 animate-spin" />
            ) : (
              <Forward aria-hidden className="size-4" />
            )}
          </button>
        ) : null}
      </nav>
    </div>
  )
}
