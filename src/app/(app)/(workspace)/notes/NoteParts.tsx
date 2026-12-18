'use client'

import { Clock, Pin, PinOff, Repeat, Trash2, X } from 'lucide-react'
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react'

import { Avatar } from '@/components/shell/Avatar'
import { type Drawing, INK, MARKER_ALPHA, PAGE_WIDTH, RULE, strokePath, strokesBounds } from '@/lib/drawing'
import { NOTE_PALETTE, type NoteDTO, type NoteImage, type NoteLabelDTO } from '@/lib/noteTypes'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { ChecklistEditor } from './Checklist'
import { LinkCard, LinkTextarea } from '@/components/links/LinkText'
import { iconButton, useDateFormat } from './NoteToolbar'

/** Inline style that paints a note in its Keep color (see `.keep-note` in globals.css). */
export const noteStyle = (color: string): React.CSSProperties | undefined => {
  const pair = NOTE_PALETTE[color]
  return pair && pair[0] ? ({ '--kl': pair[0], '--kd': pair[1] } as React.CSSProperties) : undefined
}

/** Images in justified rows of up to three, as Keep lays them out. */
export const ImageGrid: React.FC<{ images: NoteImage[]; onRemove?: (id: number) => void; rounded?: boolean }> = ({ images, onRemove, rounded }) => { // eslint-disable-line no-unused-vars
  const { t } = useI18n()
  if (!images.length) return null
  const rows: NoteImage[][] = []
  for (let i = 0; i < images.length; i += 3) rows.push(images.slice(i, i + 3))
  return (
    <div className={cn('flex flex-col gap-px overflow-hidden', rounded && 'rounded-t-[7px]')}>
      {rows.map((row, r) => (
        <div className="flex gap-px" key={r}>
          {row.map((img) => {
            const ratio = img.width && img.height ? img.width / img.height : 1
            return (
              <div className="group/img relative min-w-0" key={img.id} style={{ aspectRatio: String(ratio), flex: `${ratio} 1 0` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" className="size-full object-cover" loading="lazy" src={img.url} />
                {onRemove && (
                  <button
                    aria-label={t('keep.removeImage')}
                    className="absolute end-2 bottom-2 grid size-8 cursor-pointer place-items-center rounded-md bg-black/60 text-white opacity-0 transition-opacity group-hover/img:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation()
                      onRemove(img.id)
                    }}
                    type="button"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

/** Line positions (page units) between two points: the bottom edge of each ruled cell. */
const rules = (from: number, to: number) => {
  const out: number[] = []
  for (let v = Math.ceil(from / RULE) * RULE; v <= to; v += RULE) out.push(v - 1)
  return out
}

/** Handwriting as crisp SVG, cropped to the part that has writing on it. */
export const DrawingPreview: React.FC<{
  drawing: Drawing | null
  maxHeight?: number
  onOpen?: () => void
  onRemove?: () => void
  /** Cards: at most 1:1; a longer page shows its top part and the rest is cropped. */
  square?: boolean
}> = ({ drawing, maxHeight, onOpen, onRemove, square }) => {
  const { t } = useI18n()
  const shapes = useMemo(
    () => (drawing ? { box: strokesBounds(drawing.strokes), paths: drawing.strokes.map((s) => ({ d: strokePath(s), s })) } : null),
    [drawing],
  )
  if (!shapes?.box) return null
  const { box, paths } = shapes
  const cropped = Boolean(square) && box.height > box.width
  return (
    <div
      className={cn('group/draw relative overflow-hidden border-b border-current/10', onOpen && 'cursor-pointer')}
      onClick={
        onOpen &&
        ((e) => {
          e.stopPropagation()
          onOpen()
        })
      }
      style={cropped ? { aspectRatio: '1 / 1' } : maxHeight ? { maxHeight } : undefined}
      title={onOpen ? t('keep.editDrawing') : undefined}
    >
      <svg
        aria-label={t('draw.title')}
        className={cn('block w-full', cropped && 'h-full')}
        preserveAspectRatio={cropped ? 'xMidYMin slice' : undefined}
        role="img"
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      >
        {/* The paper's ruled lines / grid, as on the handwriting page. */}
        {drawing!.paper !== 'plain' && (
          <g opacity={0.14} stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke">
            {rules(box.y, box.y + box.height).map((y) => (
              <line key={`h${y}`} vectorEffect="non-scaling-stroke" x1={0} x2={PAGE_WIDTH} y1={y} y2={y} />
            ))}
            {drawing!.paper === 'grid' &&
              rules(0, PAGE_WIDTH).map((x) => <line key={`v${x}`} vectorEffect="non-scaling-stroke" x1={x} x2={x} y1={box.y} y2={box.y + box.height} />)}
          </g>
        )}
        {paths.map(({ d, s }, i) => (
          <path d={d} fill={s.color === INK ? 'currentColor' : s.color} fillOpacity={s.tool === 'marker' ? MARKER_ALPHA : 1} key={i} />
        ))}
      </svg>
      {onRemove && (
        <button
          aria-label={t('keep.removeDrawing')}
          className="absolute end-2 bottom-2 grid size-8 cursor-pointer place-items-center rounded-md bg-black/60 text-white opacity-0 transition-opacity group-hover/draw:opacity-100 focus-visible:opacity-100"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          title={t('keep.removeDrawing')}
          type="button"
        >
          <Trash2 aria-hidden className="size-4" />
        </button>
      )}
    </div>
  )
}

/** Reminder, label and collaborator chips under a note. */
export const NoteChips: React.FC<{
  labels: NoteLabelDTO[]
  me: Colleague
  note: NoteDTO
  onLabels?: (ids: number[]) => void // eslint-disable-line no-unused-vars
  onLabelClick?: (id: number) => void // eslint-disable-line no-unused-vars
  onReminder?: (iso: null) => void // eslint-disable-line no-unused-vars
  people: Colleague[]
}> = ({ labels, me, note, onLabelClick, onLabels, onReminder, people }) => {
  const fmt = useDateFormat()
  const { t } = useI18n()
  const named = note.labels.map((id) => labels.find((l) => l.id === id)).filter((l): l is NoteLabelDTO => Boolean(l))
  const everyone = [me, ...people]
  const others = note.mine ? note.shares.map((s) => s.user) : [note.owner, ...note.shares.map((s) => s.user).filter((u) => u !== me.id)]
  const avatars = others.map((id) => everyone.find((p) => p.id === id)).filter((p): p is Colleague => Boolean(p))
  // A repeating reminder shows its next time and is never "past" while it has one.
  const shownAt = note.nextReminderAt ?? note.reminderAt
  const past = shownAt ? new Date(shownAt).getTime() < Date.now() : false
  if (!named.length && !note.reminderAt && !avatars.length) return null
  const chip = 'group/chip relative inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-black/[.08] px-2.5 text-xs dark:bg-white/[.1]'
  return (
    <div className="flex flex-col gap-2">
      {(note.reminderAt || named.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {note.reminderAt && (
            <span className={cn(chip, past && 'line-through opacity-70')} title={t('keep.reminder')}>
              {note.recurrence ? <Repeat aria-hidden className="size-3.5" /> : <Clock aria-hidden className="size-3.5" />}
              {fmt.dateTime(shownAt!)}
              {onReminder && note.canEdit && (
                <ChipX label={t('keep.removeReminder')} onClick={() => onReminder(null)} />
              )}
            </span>
          )}
          {named.map((l) => (
            <span
              className={cn(chip, onLabelClick && 'cursor-pointer hover:bg-black/[.14] dark:hover:bg-white/[.16]')}
              key={l.id}
              onClick={(e) => {
                if (!onLabelClick) return
                e.stopPropagation()
                onLabelClick(l.id)
              }}
            >
              <span className="truncate" dir="auto">{l.name}</span>
              {onLabels && <ChipX label={t('keep.removeLabel')} onClick={() => onLabels(note.labels.filter((id) => id !== l.id))} />}
            </span>
          ))}
        </div>
      )}
      {avatars.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {avatars.map((p, i, all) => (
            <span key={p.id} title={p.name || p.mobile}>
              <Avatar className="size-[30px] ring-2 ring-white/20" id={p.id} name={p.name} src={p.avatarUrl} tone={[i, all.length]} />
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

const ChipX: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <button
    aria-label={label}
    className="-me-1.5 hidden size-5 cursor-pointer place-items-center rounded-full bg-black/20 group-hover/chip:grid dark:bg-white/20"
    onClick={(e) => {
      e.stopPropagation()
      onClick()
    }}
    type="button"
  >
    <X aria-hidden className="size-3" />
  </button>
)

const GrowTitle: React.FC<{ inputRef: React.RefObject<HTMLTextAreaElement | null>; onTab?: () => boolean; onValue: (v: string) => void; readOnly: boolean; value: string }> = ({ inputRef: ref, onTab, onValue, readOnly, value }) => { // eslint-disable-line no-unused-vars
  const { t } = useI18n()
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [ref, value])
  return (
    <textarea
      className="block min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-[1.375rem] leading-7 font-normal outline-none placeholder:text-current placeholder:opacity-60"
      dir={value ? 'auto' : undefined}
      maxLength={1000}
      onChange={(e) => onValue(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault()
        // Tab goes straight to the first list item (or the text), past the pin button.
        else if (e.key === 'Tab' && !e.shiftKey && onTab?.()) e.preventDefault()
      }}
      placeholder={t('note.title')}
      readOnly={readOnly}
      ref={ref}
      rows={1}
      value={value}
    />
  )
}

/** Title, text or checklist, chips and link previews of a note being edited (editor and composer). */
export const NoteBody: React.FC<{
  autoFocus?: 'body' | 'list' | 'title'
  labels: NoteLabelDTO[]
  me: Colleague
  note: NoteDTO
  /** Opens the handwriting paper (when the note can be edited). */
  onDraw?: () => void
  onHideLink?: (url: string) => void // eslint-disable-line no-unused-vars
  onPatch: (patch: Partial<NoteDTO>) => void // eslint-disable-line no-unused-vars
  people: Colleague[]
}> = ({ autoFocus, labels, me, note, onDraw, onHideLink, onPatch, people }) => {
  const { t } = useI18n()
  const readOnly = !note.canEdit || Boolean(note.trashedAt)
  const links = note.links.filter((l) => !l.hidden)
  const body = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLTextAreaElement>(null)
  // A new note starts in its title.
  useEffect(() => {
    if (autoFocus === 'title') title.current?.focus()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const firstField = () => body.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea:not([readonly]), input')
  const focusBody = () => {
    const el = firstField()
    if (!el) return false
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    return true
  }
  return (
    <div className="flex flex-col">
      <ImageGrid images={note.images} onRemove={readOnly ? undefined : (id) => onPatch({ images: note.images.filter((i) => i.id !== id) })} rounded />
      <DrawingPreview
        drawing={note.drawing}
        onOpen={readOnly ? undefined : onDraw}
        onRemove={readOnly ? undefined : () => onPatch({ drawing: null })}
      />
      <div className="flex items-start gap-2 px-4 pt-3">
        <GrowTitle inputRef={title} onTab={focusBody} onValue={(title) => onPatch({ title })} readOnly={readOnly} value={note.title} />
        {!readOnly && (
          <button className={cn(iconButton, '-me-2 -mt-1')} onClick={() => onPatch({ pinned: !note.pinned })} title={t(note.pinned ? 'keep.unpin' : 'keep.pin')} tabIndex={-1} type="button">
            {note.pinned ? <PinOff aria-hidden className="size-5" /> : <Pin aria-hidden className="size-5" />}
          </button>
        )}
      </div>
      <div className={cn('pt-2 pb-3', note.isList ? 'px-1' : 'px-4')} ref={body}
        // Shift+Tab from the first field goes back to the title, past checkboxes and the pin.
        onKeyDown={(e) => {
          if (e.key !== 'Tab' || !e.shiftKey || e.defaultPrevented || e.target !== firstField()) return
          e.preventDefault()
          title.current?.focus()
        }}
      >
        {note.isList ? (
          <ChecklistEditor autoFocus={autoFocus === 'list'} items={note.items} onItems={(items) => onPatch({ items })} readOnly={readOnly} />
        ) : (
          <LinkTextarea
            autoFocus={autoFocus === 'body'}
            className="min-h-[1.5rem] text-[0.95rem] leading-6"
            onValue={(content) => onPatch({ content })}
            placeholder={t('keep.takeNote')}
            readOnly={readOnly}
            value={note.content}
          />
        )}
      </div>
      <div className="px-4 pb-2">
        <NoteChips
          labels={labels}
          me={me}
          note={note}
          onLabels={readOnly || !note.mine ? undefined : (ids) => onPatch({ labels: ids })}
          onReminder={readOnly ? undefined : () => onPatch({ nextReminderAt: null, recurrence: null, reminderAt: null })}
          people={people}
        />
      </div>
      {links.length > 0 && (
        <div className="flex flex-col gap-2 px-4 pb-2">
          {links.map((link) => (
            <LinkCard editor key={link.url} link={link} onRemove={readOnly || !onHideLink ? undefined : () => onHideLink(link.url)} />
          ))}
        </div>
      )}
    </div>
  )
}
