'use client'

import {
  Archive,
  ArchiveRestore,
  BellPlus,
  Check,
  CheckSquare,
  Copy,
  Droplet,
  ImagePlus,
  MoreVertical,
  Palette,
  Plus,
  Redo2,
  Search,
  Square,
  Tag,
  Trash2,
  RotateCcw,
  Signature,
  Undo2,
  Users,
} from 'lucide-react'
import React, { useRef, useState } from 'react'

import { DuePicker } from '@/components/board/DuePicker'
import { ShareButton } from '@/components/shell/ShareDialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { MessageKey } from '@/lib/i18n/messages'
import { NOTE_PALETTE, type NoteLabelDTO, type NoteShare } from '@/lib/noteTypes'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { CheckBox } from './Checklist'
import type { Recurrence } from '@/lib/recurrence'

export const iconButton =
  'grid size-[34px] shrink-0 cursor-pointer place-items-center rounded-full opacity-75 transition hover:bg-black/10 hover:opacity-100 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-white/10'

export const COLOR_NAMES: Record<string, MessageKey> = {
  blossom: 'keep.color.blossom',
  chalk: 'keep.color.chalk',
  clay: 'keep.color.clay',
  coral: 'keep.color.coral',
  default: 'keep.color.default',
  dusk: 'keep.color.dusk',
  fog: 'keep.color.fog',
  mint: 'keep.color.mint',
  peach: 'keep.color.peach',
  sage: 'keep.color.sage',
  sand: 'keep.color.sand',
  storm: 'keep.color.storm',
}

/** Keep's background palette, light and dark. */
export const ColorMenu: React.FC<{ className?: string; onColor: (c: string) => void; value?: string }> = ({ className, onColor, value }) => { // eslint-disable-line no-unused-vars
  const { t } = useI18n()
  return (
    <Popover>
      <PopoverTrigger className={className ?? iconButton} onClick={(e) => e.stopPropagation()} title={t('keep.background')}>
        <Palette aria-hidden className="size-[18px]" />
      </PopoverTrigger>
      <PopoverContent className="w-auto rounded-lg p-2" onClick={(e) => e.stopPropagation()}>
        <div className="grid grid-cols-6 gap-1 sm:flex">
          {Object.entries(NOTE_PALETTE).map(([key, [light, dark]]) => (
            <button
              aria-label={t(COLOR_NAMES[key]!)}
              className={cn(
                'relative grid size-8 cursor-pointer place-items-center rounded-full border-2 transition hover:border-foreground/70',
                value === key ? 'border-foreground' : key === 'default' ? 'border-border' : 'border-transparent',
              )}
              key={key}
              onClick={() => onColor(key)}
              style={key === 'default' ? undefined : ({ '--kl': light, '--kd': dark } as React.CSSProperties)}
              title={t(COLOR_NAMES[key]!)}
              type="button"
            >
              <span className={cn('absolute inset-0.5 rounded-full', key !== 'default' && 'keep-swatch')} />
              {key === 'default' && <Droplet aria-hidden className="relative size-4 opacity-70" />}
              {value === key && (
                <Check aria-hidden className="absolute -end-1 -top-1 size-3.5 rounded-full bg-foreground p-0.5 text-background" />
              )}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export const useDateFormat = () => {
  const { locale } = useI18n()
  const tag = locale === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US'
  return {
    dateTime: (iso: string) =>
      new Intl.DateTimeFormat(tag, { day: 'numeric', hour: '2-digit', minute: '2-digit', month: 'short' }).format(new Date(iso)),
    edited: (iso: string) => {
      const d = new Date(iso)
      const today = new Date().toDateString() === d.toDateString()
      return new Intl.DateTimeFormat(tag, today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(d)
    },
    time: (d: Date) => new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit' }).format(d),
    weekday: (d: Date) => new Intl.DateTimeFormat(tag, { weekday: 'short' }).format(d),
  }
}

/** Sets a note's reminder: its time and, when given, its repeat rule (`undefined`: unchanged). */
export type OnReminder = (iso: null | string, recurrence?: null | Recurrence) => void // eslint-disable-line no-unused-vars

/** "Remind me": the same date-and-time picker as task due dates and project reminders. */
export const ReminderMenu: React.FC<{ onReminder: OnReminder; recurrence: null | Recurrence; value: null | string }> = ({
  onReminder,
  recurrence,
  value,
}) => {
  const { t } = useI18n()
  // The picker reports the rule just before the time; both go out as one change.
  const rule = useRef<null | Recurrence | undefined>(undefined)
  return (
    <DuePicker
      clearLabel={t('keep.removeReminder')}
      kind="event"
      onChange={(iso) => {
        onReminder(iso, iso ? rule.current : null)
        rule.current = undefined
      }}
      repeat={{ onChange: (r) => (rule.current = r), value: recurrence }}
      title={t('keep.reminder')}
      trigger={
        <button className={iconButton} title={t('keep.remindMe')} type="button">
          <BellPlus aria-hidden className="size-[18px]" />
        </button>
      }
      value={value}
    />
  )
}

/** "Label note": search, tick labels, create one from the search text. */
export const LabelPicker: React.FC<{
  labels: NoteLabelDTO[]
  onChange: (ids: number[]) => void // eslint-disable-line no-unused-vars
  onCreate: (name: string) => Promise<NoteLabelDTO | null> // eslint-disable-line no-unused-vars
  value: number[]
}> = ({ labels, onChange, onCreate, value }) => {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const clean = q.trim()
  const shown = labels.filter((l) => l.name.toLocaleLowerCase().includes(clean.toLocaleLowerCase()))
  const exact = labels.some((l) => l.name.toLocaleLowerCase() === clean.toLocaleLowerCase())
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  return (
    <div className="flex flex-col" onClick={(e) => e.stopPropagation()}>
      <p className="px-3 pt-1 text-sm font-medium">{t('keep.labelNote')}</p>
      <label className="mx-3 my-2 flex items-center gap-2 border-b pb-1">
        <input
          autoFocus
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          maxLength={50}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={async (e) => {
            if (e.key === 'Enter' && clean && !exact) {
              const label = await onCreate(clean)
              if (label) (onChange([...value, label.id]), setQ(''))
            }
          }}
          placeholder={t('keep.labelSearch')}
          value={q}
        />
        <Search aria-hidden className="size-3.5 opacity-60" />
      </label>
      <ul className="max-h-60 overflow-y-auto">
        {shown.map((l) => (
          <li key={l.id}>
            <button className="flex w-full cursor-pointer items-center gap-3 px-3 py-1.5 text-start text-sm hover:bg-muted" onClick={() => toggle(l.id)} type="button">
              <CheckBox checked={value.includes(l.id)} onToggle={() => toggle(l.id)} />
              <span className="min-w-0 flex-1 truncate" dir="auto">{l.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {clean && !exact && (
        <button
          className="flex cursor-pointer items-center gap-2 border-t px-3 py-2 text-start text-sm hover:bg-muted"
          onClick={async () => {
            const label = await onCreate(clean)
            if (label) (onChange([...value, label.id]), setQ(''))
          }}
          type="button"
        >
          <Plus aria-hidden className="size-4" />
          {t('keep.createLabel', { name: clean })}
        </button>
      )}
    </div>
  )
}

export type ToolbarProps = {
  canUndo?: boolean
  canRedo?: boolean
  colleagues: Colleague[]
  isList: boolean
  labels: NoteLabelDTO[]
  mode: 'card' | 'composer' | 'editor'
  note: { archived: boolean; canEdit: boolean; color: string; hasDrawing?: boolean; id?: number; labels: number[]; mine: boolean; recurrence: null | Recurrence; reminderAt: null | string; shares: NoteShare[]; title: string; trashedAt: null | string }
  onArchive: () => void
  onClose?: () => void
  onColor: (c: string) => void // eslint-disable-line no-unused-vars
  onCopy?: () => void
  onCreateLabel: (name: string) => Promise<NoteLabelDTO | null> // eslint-disable-line no-unused-vars
  onDeleteForever?: () => void
  /** Opens the handwriting paper (composer and editor). */
  onDraw?: () => void
  onImages: (files: File[]) => void // eslint-disable-line no-unused-vars
  onLabels: (ids: number[]) => void // eslint-disable-line no-unused-vars
  onRedo?: () => void
  onReminder: OnReminder
  onRestore?: () => void
  onShares?: (rows: NoteShare[]) => void // eslint-disable-line no-unused-vars
  onToggleList: () => void
  onTrash?: () => void
  onUndo?: () => void
}

/** The row of note actions under a card (on hover), in the editor and in the composer. */
export const NoteToolbar: React.FC<ToolbarProps> = (p) => {
  const { dir, t } = useI18n()
  const file = useRef<HTMLInputElement>(null)
  const [labelsOpen, setLabelsOpen] = useState(false)
  const { note } = p
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()

  if (note.trashedAt) {
    return (
      <div className="flex items-center gap-1" onClick={stop}>
        {note.mine && (
          <>
            <button className={iconButton} onClick={p.onDeleteForever} title={t('keep.deleteForever')} type="button">
              <Trash2 aria-hidden className="size-[18px]" />
            </button>
            <button className={iconButton} onClick={p.onRestore} title={t('keep.restore')} type="button">
              <RotateCcw aria-hidden className="size-[18px]" />
            </button>
          </>
        )}
        {p.onClose && (
          <button className="ms-auto cursor-pointer rounded-md px-6 py-2 text-sm font-medium hover:bg-black/10 dark:hover:bg-white/10" onClick={p.onClose} type="button">
            {t('keep.close')}
          </button>
        )}
      </div>
    )
  }

  const editable = note.canEdit
  return (
    <div className="flex flex-wrap items-center gap-0.5" onClick={stop}>
      {editable && <ColorMenu onColor={p.onColor} value={note.color} />}
      {editable && <ReminderMenu onReminder={p.onReminder} recurrence={note.recurrence} value={note.reminderAt} />}
      {note.mine && note.id && p.onShares ? (
        <ShareButton
          collection="notes"
          colleagues={p.colleagues}
          id={note.id}
          onSaved={p.onShares}
          shares={note.shares}
          title={note.title || t('nav.notes')}
          trigger={(open) => (
            <button className={iconButton} onClick={open} title={t('keep.collaborator')} type="button">
              <Users aria-hidden className="size-[18px]" />
            </button>
          )}
        />
      ) : (
        p.mode !== 'card' && (
          <button className={iconButton} disabled title={t('keep.collaborator')} type="button">
            <Users aria-hidden className="size-[18px]" />
          </button>
        )
      )}
      {editable && (
        <>
          <button className={iconButton} onClick={() => file.current?.click()} title={t('keep.addImage')} type="button">
            <ImagePlus aria-hidden className="size-[18px]" />
          </button>
          <input
            accept="image/*"
            className="hidden"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ''
              if (files.length) p.onImages(files)
            }}
            ref={file}
            type="file"
          />
          {p.onDraw && (
            <button className={iconButton} onClick={p.onDraw} title={t(note.hasDrawing ? 'keep.editDrawing' : 'keep.addDrawing')} type="button">
              <Signature aria-hidden className="size-[18px]" />
            </button>
          )}
          <button className={iconButton} onClick={p.onArchive} title={t(note.archived ? 'keep.unarchive' : 'keep.archive')} type="button">
            {note.archived ? <ArchiveRestore aria-hidden className="size-[18px]" /> : <Archive aria-hidden className="size-[18px]" />}
          </button>
        </>
      )}
      <Popover onOpenChange={setLabelsOpen} open={labelsOpen}>
        <DropdownMenu dir={dir} modal={false}>
          <PopoverAnchor asChild>
            <DropdownMenuTrigger className={iconButton} title={t('keep.more')}>
              <MoreVertical aria-hidden className="size-[18px]" />
            </DropdownMenuTrigger>
          </PopoverAnchor>
          <DropdownMenuContent align="start" onClick={stop}>
            {note.mine && p.onTrash && <DropdownMenuItem onSelect={p.onTrash}><Trash2 aria-hidden />{t('keep.deleteNote')}</DropdownMenuItem>}
            {note.mine && (
              <DropdownMenuItem onSelect={() => setTimeout(() => setLabelsOpen(true), 0)}>
                <Tag aria-hidden />
                {t(note.labels.length ? 'keep.changeLabels' : 'keep.addLabel')}
              </DropdownMenuItem>
            )}
            {editable && <DropdownMenuItem onSelect={p.onToggleList}>{p.isList ? <Square aria-hidden /> : <CheckSquare aria-hidden />}{t(p.isList ? 'keep.hideCheckboxes' : 'keep.showCheckboxes')}</DropdownMenuItem>}
            {p.onCopy && <DropdownMenuItem onSelect={p.onCopy}><Copy aria-hidden />{t('keep.copy')}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
        <PopoverContent align="start" className="w-64 rounded-lg px-0 py-2">
          <LabelPicker labels={p.labels} onChange={p.onLabels} onCreate={p.onCreateLabel} value={note.labels} />
        </PopoverContent>
      </Popover>
      {p.mode !== 'card' && editable && (
        <>
          <button className={iconButton} disabled={!p.canUndo} onClick={p.onUndo} title={t('keep.undo')} type="button">
            <Undo2 aria-hidden className="size-[18px]" />
          </button>
          <button className={iconButton} disabled={!p.canRedo} onClick={p.onRedo} title={t('keep.redo')} type="button">
            <Redo2 aria-hidden className="size-[18px]" />
          </button>
        </>
      )}
      {p.onClose && (
        <button className="ms-auto cursor-pointer rounded-md px-6 py-2 text-sm font-medium hover:bg-black/10 dark:hover:bg-white/10" onClick={p.onClose} type="button">
          {t('keep.close')}
        </button>
      )}
    </div>
  )
}
