'use client'

import { Check, Loader2, Repeat, StopCircle, X } from 'lucide-react'
import React, { useState } from 'react'

import type { SeriesInfo } from '@/app/(app)/seriesActions'
import { describeRecurrence } from '@/lib/recurrence'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { dueLabel } from './DuePicker'

/**
 * A repeating task's or meeting's series at a glance: its rule, the last occurrences (tasks:
 * approved on time, late, missed; meetings: with minutes or not), the next one, and — for whoever
 * manages the series — a two-press "stop".
 */
export const SeriesStrip: React.FC<{
  info: SeriesInfo
  onStop?: () => Promise<void>
  /** The occurrence this strip is shown on, ringed in the history. */
  currentId?: number
}> = ({ currentId, info, onStop }) => {
  const { locale, t } = useI18n()
  const [confirm, setConfirm] = useState(false)
  const [stopping, setStopping] = useState(false)
  const now = Date.now()
  const isTask = info.kind === 'task'
  const past = info.history.filter((o) => o.approved || Date.parse(o.at) < now)
  const onTime = past.filter((o) => o.approved && o.onTime).length
  const percent = past.length ? Math.round((onTime / past.length) * 100) : null

  return (
    <section className="tb-rise flex flex-col gap-2.5 rounded-2xl border border-primary/20 bg-primary/5 p-3">
      <header className="flex flex-wrap items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
          <Repeat aria-hidden className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1 text-sm font-semibold">
          {describeRecurrence(info.rule, info.anchor, locale, t)}
          {!info.active && (
            <span className="ms-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {t('repeat.series.inactive')}
            </span>
          )}
        </span>
        {info.active && info.canManage && onStop && (
          <button
            className={cn(
              'flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors',
              confirm ? 'bg-destructive/10 text-destructive' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
            disabled={stopping}
            onClick={async () => {
              if (!confirm) return setConfirm(true)
              setStopping(true)
              await onStop().finally(() => setStopping(false))
            }}
            type="button"
          >
            {stopping ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <StopCircle aria-hidden className="size-3.5" />}
            {t(confirm ? 'repeat.series.stopConfirm' : 'repeat.series.stop')}
          </button>
        )}
      </header>

      {info.history.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="me-1 text-xs font-medium text-muted-foreground">{t('repeat.series.history')}</span>
          {info.history.map((o) => {
            const due = Date.parse(o.at) < now
            const state = isTask
              ? o.approved
                ? o.onTime
                  ? 'ok'
                  : 'late'
                : due
                  ? 'missed'
                  : 'open'
              : o.done
                ? 'ok'
                : due
                  ? 'late'
                  : 'open'
            return (
              <span
                key={o.id}
                className={cn(
                  'grid size-6 place-items-center rounded-full text-white transition-transform',
                  state === 'ok' && 'bg-emerald-500',
                  state === 'late' && 'bg-amber-500',
                  state === 'missed' && 'bg-rose-500',
                  state === 'open' && 'bg-background text-muted-foreground ring-1 ring-border',
                  o.id === currentId && 'ring-2 ring-primary ring-offset-1 ring-offset-background',
                )}
                title={dueLabel(new Date(o.at), locale)}
              >
                {state === 'missed' ? (
                  <X aria-hidden className="size-3.5" />
                ) : state === 'open' ? (
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                ) : (
                  <Check aria-hidden className="size-3.5" />
                )}
              </span>
            )
          })}
          {isTask && percent !== null && (
            <span className="ms-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {t('repeat.series.onTime', { p: percent })}
            </span>
          )}
        </div>
      )}

      {info.active && info.planned[0] && (
        <p className="text-xs text-muted-foreground">
          {t('repeat.series.next', { date: dueLabel(new Date(info.planned[0]), locale) })}
        </p>
      )}
    </section>
  )
}
