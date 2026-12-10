'use client'

import { Check, Minus, Plus } from 'lucide-react'
import React, { useMemo, useState } from 'react'

import { MonthGrid, type MonthRef } from '@/components/board/MonthGrid'
import { localizeDigits } from '@/lib/i18n/digits'
import type { MessageKey } from '@/lib/i18n/messages'
import {
  dateIn,
  describeRecurrence,
  monthLength,
  nthOf,
  presetsFor,
  sameRule,
  tehranDay,
  WEEKDAYS_FA,
  weekdayOf,
  type Freq,
  type Recurrence,
} from '@/lib/recurrence'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { formatLongDay, startOfDay, ymd } from './DuePicker'

const FREQS: Freq[] = ['daily', 'weekly', 'monthly', 'yearly']
const EN_SHORT = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']
const chip = (active: boolean) =>
  cn(
    'min-h-9 cursor-pointer rounded-full px-3 text-xs font-semibold transition-colors',
    active ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25' : 'bg-muted/60 hover:bg-primary/10 hover:text-primary',
  )

/** An option row: a check when chosen, the caption, and a hint. */
const Row: React.FC<{ active: boolean; hint?: string; label: string; onClick: () => void }> = ({
  active,
  hint,
  label,
  onClick,
}) => (
  <button
    aria-pressed={active}
    className={cn(
      'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-start text-sm transition-colors',
      active ? 'bg-primary/10 font-bold text-primary' : 'hover:bg-muted',
    )}
    onClick={onClick}
    type="button"
  >
    <span className="grid size-5 shrink-0 place-items-center">
      {active && <Check aria-hidden className="size-4" />}
    </span>
    <span className="min-w-0 flex-1 truncate">{label}</span>
    {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
  </button>
)

/**
 * The repeat choices of the date picker: none, presets for the chosen date, or a custom rule
 * (every n days/weeks/months/years, weekdays, day of month or nth weekday, and an end).
 */
export const RepeatPanel: React.FC<{
  anchor: Date
  onCancel: () => void
  onPick: (rule: null | Recurrence) => void // eslint-disable-line no-unused-vars
  value: null | Recurrence
}> = ({ anchor, onCancel, onPick, value }) => {
  const { locale, t } = useI18n()
  const presets = useMemo(() => presetsFor(anchor, locale, t), [anchor, locale, t])
  const isPreset = !value || presets.some((p) => sameRule(p.rule, value))
  const [custom, setCustom] = useState(!isPreset)
  const calendar = value?.calendar ?? (locale === 'fa' ? 'jalali' : 'gregorian')
  const [draft, setDraft] = useState<Recurrence>(
    () => value ?? { calendar, freq: 'weekly', interval: 1 },
  )
  const [ends, setEnds] = useState<'count' | 'never' | 'until'>(
    value?.until ? 'until' : value?.count ? 'count' : 'never',
  )
  const [month, setMonth] = useState<MonthRef>(() => ymd(value?.until ? new Date(value.until) : anchor, locale))

  const first = tehranDay(anchor)
  const anchorWeekday = weekdayOf(first)
  const weekdays = draft.byWeekday?.length ? draft.byWeekday : [anchorWeekday]
  // Weekday buttons in the week's own order: Saturday first in Persian, Sunday first in English.
  const order = locale === 'fa' ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0]
  const dayName = (w: number) => (locale === 'fa' ? WEEKDAYS_FA[w]! : EN_SHORT[w]!)
  const nth = nthOf(first, draft.calendar)
  const lateInMonth = (() => {
    const { d, m, y } = dateIn(first, draft.calendar)
    return d + 7 > monthLength(y, m, draft.calendar)
  })()

  const set = (patch: Partial<Recurrence>) => setDraft((r) => ({ ...r, ...patch }))
  const toggleDay = (w: number) => {
    const next = weekdays.includes(w) ? weekdays.filter((d) => d !== w) : [...weekdays, w]
    if (next.length) set({ byWeekday: next.sort((a, b) => a - b) })
  }
  const finalRule = (): Recurrence => {
    const rule: Recurrence = { calendar: draft.calendar, freq: draft.freq, interval: draft.interval }
    if (draft.freq === 'weekly' && draft.byWeekday?.length && !(draft.byWeekday.length === 1 && draft.byWeekday[0] === anchorWeekday))
      rule.byWeekday = draft.byWeekday
    if (draft.freq === 'monthly' && draft.monthMode === 'nth') {
      rule.monthMode = 'nth'
      rule.nth = draft.nth ?? nth
    }
    if (ends === 'until' && draft.until) rule.until = draft.until
    if (ends === 'count') rule.count = draft.count ?? 10
    return rule
  }

  if (!custom)
    return (
      <div className="tb-rise flex flex-col gap-1 p-3">
        <Row active={!value} label={t('repeat.none')} onClick={() => onPick(null)} />
        {presets.map((p) => (
          <Row key={p.key} active={!!value && sameRule(p.rule, value)} label={p.label} onClick={() => onPick(p.rule)} />
        ))}
        <Row active={!isPreset} hint={!isPreset && value ? describeRecurrence(value, anchor, locale, t) : undefined} label={t('repeat.custom')} onClick={() => setCustom(true)} />
      </div>
    )

  const stepper = (
    <span className="flex items-center rounded-full bg-muted/60 p-0.5">
      <button
        aria-label="-"
        className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-background disabled:opacity-40"
        disabled={draft.interval <= 1}
        onClick={() => set({ interval: draft.interval - 1 })}
        type="button"
      >
        <Minus aria-hidden className="size-3.5" />
      </button>
      <span className="min-w-6 text-center text-sm font-bold tabular-nums">
        {localizeDigits(String(draft.interval), locale)}
      </span>
      <button
        aria-label="+"
        className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-background disabled:opacity-40"
        disabled={draft.interval >= 99}
        onClick={() => set({ interval: draft.interval + 1 })}
        type="button"
      >
        <Plus aria-hidden className="size-3.5" />
      </button>
    </span>
  )

  return (
    <div className="tb-rise flex flex-col">
      <div className="flex max-h-[26rem] flex-col gap-4 overflow-y-auto p-4">
        <section className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{t('repeat.every')}</span>
          {stepper}
          <span className="flex flex-wrap gap-1">
            {FREQS.map((f) => (
              <button key={f} className={chip(draft.freq === f)} onClick={() => set({ freq: f })} type="button">
                {t(`repeat.unit.${f}` as MessageKey)}
              </button>
            ))}
          </span>
        </section>

        {draft.freq === 'weekly' && (
          <section className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-muted-foreground">{t('repeat.onDays')}</span>
            <div className="flex justify-between gap-1">
              {order.map((w) => {
                const on = weekdays.includes(w)
                return (
                  <button
                    key={w}
                    aria-pressed={on}
                    className={cn(
                      'grid size-9 cursor-pointer place-items-center rounded-full text-[0.7rem] font-bold transition-colors',
                      on
                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25'
                        : cn('bg-muted/60 hover:bg-primary/10 hover:text-primary', w === 6 && 'text-rose-500/90'),
                    )}
                    onClick={() => toggleDay(w)}
                    title={locale === 'fa' ? WEEKDAYS_FA[w] : undefined}
                    type="button"
                  >
                    {locale === 'fa' ? dayName(w).slice(0, 1) : dayName(w)}
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {draft.freq === 'monthly' && (
          <section className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-muted-foreground">{t('repeat.monthBy')}</span>
            <div className="flex flex-wrap gap-1">
              <button className={chip(draft.monthMode !== 'nth')} onClick={() => set({ monthMode: 'day', nth: undefined })} type="button">
                {t('repeat.monthBy.day', { d: dateIn(first, draft.calendar).d })}
              </button>
              {nth !== -1 && (
                <button className={chip(draft.monthMode === 'nth' && (draft.nth ?? nth) === nth)} onClick={() => set({ monthMode: 'nth', nth })} type="button">
                  {t('repeat.monthBy.nth', {
                    day: locale === 'fa' ? WEEKDAYS_FA[anchorWeekday]! : describeDay(anchorWeekday),
                    nth: t(`repeat.nth.${nth}` as MessageKey),
                  })}
                </button>
              )}
              {(nth === -1 || lateInMonth) && (
                <button className={chip(draft.monthMode === 'nth' && draft.nth === -1)} onClick={() => set({ monthMode: 'nth', nth: -1 })} type="button">
                  {t('repeat.monthBy.nth', {
                    day: locale === 'fa' ? WEEKDAYS_FA[anchorWeekday]! : describeDay(anchorWeekday),
                    nth: t('repeat.nth.-1'),
                  })}
                </button>
              )}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted-foreground">{t('repeat.ends')}</span>
          <div className="flex flex-wrap items-center gap-1">
            <button className={chip(ends === 'never')} onClick={() => setEnds('never')} type="button">
              {t('repeat.ends.never')}
            </button>
            <button
              className={chip(ends === 'until')}
              onClick={() => {
                setEnds('until')
                if (!draft.until) {
                  // A month after the anchor, at the end of that day.
                  const d = startOfDay(anchor)
                  d.setMonth(d.getMonth() + 1)
                  d.setHours(23, 59, 0, 0)
                  set({ until: d.toISOString() })
                  setMonth(ymd(d, locale))
                }
              }}
              type="button"
            >
              {t('repeat.ends.until')}
            </button>
            <button className={chip(ends === 'count')} onClick={() => setEnds('count')} type="button">
              {t('repeat.ends.count')}
            </button>
            {ends === 'count' && (
              <span className="flex items-center gap-1.5 text-sm">
                <input
                  className="h-9 w-16 rounded-full border bg-background px-3 text-center tabular-nums"
                  dir="ltr"
                  inputMode="numeric"
                  max={999}
                  min={1}
                  onChange={(e) => set({ count: Math.max(1, Math.min(999, Number(e.target.value) || 1)) })}
                  type="number"
                  value={draft.count ?? 10}
                />
                {t('repeat.times')}
              </span>
            )}
          </div>
          {ends === 'until' && (
            <div className="tb-rise rounded-2xl border p-2">
              <MonthGrid
                month={month}
                onMonth={setMonth}
                onPick={(day) => {
                  const d = new Date(day)
                  d.setHours(23, 59, 0, 0)
                  set({ until: d.toISOString() })
                }}
                value={draft.until ? new Date(draft.until) : null}
              />
              {draft.until && (
                <p className="mt-2 text-center text-xs font-semibold text-primary">
                  {formatLongDay(new Date(draft.until), locale)}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="flex items-center gap-2 border-t p-3">
        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-primary">
          {describeRecurrence(finalRule(), anchor, locale, t)}
        </span>
        <button
          className="min-h-10 cursor-pointer rounded-xl px-4 text-sm font-semibold transition-colors hover:bg-muted"
          onClick={() => (isPreset ? setCustom(false) : onCancel())}
          type="button"
        >
          {t('common.cancel')}
        </button>
        <button
          className="min-h-10 cursor-pointer rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          onClick={() => onPick(finalRule())}
          type="button"
        >
          {t('repeat.apply')}
        </button>
      </div>
    </div>
  )
}

const describeDay = (w: number) => ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][w]!
