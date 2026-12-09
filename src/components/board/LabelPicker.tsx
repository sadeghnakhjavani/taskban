'use client'

import { Check, Plus, Tag } from 'lucide-react'
import React, { useState } from 'react'

import { COLORS } from '@/components/shell/CreateDialogs'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import type { BoardLabel } from './CardDialog'

/** The label palette as a row of round swatches. */
export const Swatches: React.FC<{
  onChange: (color: string) => void // eslint-disable-line no-unused-vars
  value: string
}> = ({ onChange, value }) => {
  const { t } = useI18n()
  return (
    <div aria-label={t('label.color')} className="flex flex-wrap gap-1.5" role="radiogroup">
      {COLORS.map((c) => (
        <button
          key={c}
          aria-checked={value === c}
          aria-label={c}
          className={cn(
            'grid size-6 cursor-pointer place-items-center rounded-full ring-offset-2 ring-offset-background transition-shadow',
            value === c && 'ring-2 ring-foreground/60',
          )}
          onClick={() => onChange(c)}
          role="radio"
          style={{ background: c }}
          type="button"
        >
          {value === c && <Check aria-hidden className="size-3.5 text-white" />}
        </button>
      ))}
    </div>
  )
}

export const labelField = 'h-9 min-w-0 flex-1 rounded-lg bg-muted px-2.5 text-sm'

/* eslint-disable no-unused-vars */
type Props = {
  chipClassName: string
  disabled?: boolean
  labels: BoardLabel[]
  /** Project admins only; without it the picker only ticks existing labels. */
  onCreate?: (name: string, color: string) => Promise<boolean>
  onToggle: (id: number) => void
  selected: number[]
}
/* eslint-enable no-unused-vars */

/**
 * A card's label menu: tick labels on and off; project admins can also create one (name and
 * color). Renaming, recoloring and deleting live in the project's Labels tab (admins only).
 */
export const LabelPicker: React.FC<Props> = ({
  chipClassName,
  disabled,
  labels,
  onCreate,
  onToggle,
  selected,
}) => {
  const { dir, t } = useI18n()
  const [draft, setDraft] = useState('')
  const [draftColor, setDraftColor] = useState<string>(COLORS[labels.length % COLORS.length]!)
  // With no labels yet the form starts as a single "new label" button.
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)

  const create = async () => {
    const name = draft.trim()
    if (!name || busy || !onCreate) return
    setBusy(true)
    try {
      if (await onCreate(name, draftColor)) {
        setDraft('')
        setDraftColor(COLORS[(labels.length + 1) % COLORS.length]!)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover onOpenChange={(open) => !open && setAdding(false)}>
      <PopoverTrigger aria-label={t('card.label')} className={chipClassName} disabled={disabled}>
        <Tag aria-hidden className="size-4" />
        {selected.length ? <Plus aria-hidden className="size-3.5" /> : t('card.label')}
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-72 flex-col gap-2 p-2" dir={dir}>
        <p className="px-1.5 pt-1 text-xs font-semibold text-muted-foreground">
          {t('card.new.labels')}
        </p>

        {labels.length > 0 && (
          <ul className="flex flex-col gap-0.5">
            {labels.map((l) => (
              <li key={l.id}>
                <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-sm hover:bg-muted">
                  <input
                    checked={selected.includes(l.id)}
                    className="size-4 accent-primary"
                    onChange={() => onToggle(l.id)}
                    type="checkbox"
                  />
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-full"
                    style={{ background: l.color }}
                  />
                  <span className="truncate">{l.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}

        {!onCreate ? (
          labels.length === 0 && (
            <p className="px-1.5 text-sm text-muted-foreground">{t('label.none')}</p>
          )
        ) : labels.length === 0 && !adding ? (
          <>
            <p className="px-1.5 text-sm text-muted-foreground">{t('label.none')}</p>
            <button
              className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"
              onClick={() => setAdding(true)}
              type="button"
            >
              <Plus aria-hidden className="size-4" />
              {t('card.new.addLabel')}
            </button>
          </>
        ) : (
          <div className={cn('flex flex-col gap-2', labels.length > 0 && 'border-t pt-2')}>
            <div className="flex items-center gap-1">
              <input
                aria-label={t('card.new.addLabel')}
                autoFocus={labels.length === 0}
                className={labelField}
                maxLength={40}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void create()
                  }
                }}
                placeholder={t('card.new.newLabel')}
                value={draft}
              />
              <button
                aria-label={t('card.new.addLabel')}
                className="grid size-9 cursor-pointer place-items-center rounded-lg text-white disabled:opacity-40"
                disabled={!draft.trim() || busy}
                onClick={() => void create()}
                style={{ background: draftColor }}
                type="button"
              >
                <Check aria-hidden className="size-4" />
              </button>
            </div>
            <Swatches onChange={setDraftColor} value={draftColor} />
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
