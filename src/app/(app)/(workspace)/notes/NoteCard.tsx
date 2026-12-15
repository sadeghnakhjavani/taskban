'use client'

import { Check, Pin, PinOff } from 'lucide-react'
import React from 'react'

import type { NoteDTO, NoteLabelDTO, NoteShare } from '@/lib/noteTypes'
import type { Colleague } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { ChecklistPreview } from './Checklist'
import { LinkCard, Linkified } from '@/components/links/LinkText'
import { DrawingPreview, ImageGrid, NoteChips, noteStyle } from './NoteParts'
import { iconButton, NoteToolbar } from './NoteToolbar'
import type { OnReminder } from './NoteToolbar'

export type CardActions = {
  onArchive: () => void
  onColor: (c: string) => void // eslint-disable-line no-unused-vars
  onCopy: () => void
  onCreateLabel: (name: string) => Promise<NoteLabelDTO | null> // eslint-disable-line no-unused-vars
  onDeleteForever: () => void
  onImages: (files: File[]) => void // eslint-disable-line no-unused-vars
  onLabels: (ids: number[]) => void // eslint-disable-line no-unused-vars
  onPin: () => void
  onReminder: OnReminder
  onRestore: () => void
  onShares: (rows: NoteShare[]) => void // eslint-disable-line no-unused-vars
  onToggleItem: (id: string) => void // eslint-disable-line no-unused-vars
  onToggleList: () => void
  onTrash: () => void
}

/** A note in the grid: Keep's card with hover toolbar, select check and pin. */
export const NoteCard: React.FC<{
  actions: CardActions
  colleagues: Colleague[]
  dragging: boolean
  hidden: boolean
  labels: NoteLabelDTO[]
  me: Colleague
  note: NoteDTO
  onDragEnd: () => void
  onDragStart: () => void
  onDrop: () => void
  onLabelClick: (id: number) => void // eslint-disable-line no-unused-vars
  onOpen: () => void
  onSelect: () => void
  selected: boolean
  selecting: boolean
}> = ({
  actions,
  colleagues,
  dragging,
  hidden,
  labels,
  me,
  note,
  onDragEnd,
  onDragStart,
  onDrop,
  onLabelClick,
  onOpen,
  onSelect,
  selected,
  selecting,
}) => {
  const { dir, t } = useI18n()
  const links = note.links.filter((l) => !l.hidden)
  const empty =
    !note.title && !note.content && !note.items.length && !note.images.length && !note.drawing
  const trashed = Boolean(note.trashedAt)
  return (
    <article
      aria-selected={selected}
      className={cn(
        'keep-note group/card relative flex cursor-default flex-col rounded-lg border transition-[box-shadow,opacity] duration-150 hover:shadow-[0_1px_2px_0_rgba(60,64,67,.3),0_1px_3px_1px_rgba(60,64,67,.15)] dark:hover:shadow-[0_1px_2px_0_rgba(0,0,0,.6),0_1px_3px_1px_rgba(0,0,0,.3)]',
        selected && 'ring-2 ring-foreground',
        hidden && 'invisible',
        dragging && 'opacity-40',
      )}
      data-shortcut="item"
      draggable={!trashed && !selecting}
      onClick={() => (selecting ? onSelect() : onOpen())}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.target !== e.currentTarget) return
        e.preventDefault()
        if (selecting) onSelect()
        else onOpen()
      }}
      tabIndex={0}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        onDragStart()
      }}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
      style={noteStyle(note.color)}
    >
      <button
        aria-label={t('keep.select')}
        className={cn(
          'absolute -start-2.5 -top-2.5 z-10 grid size-[22px] cursor-pointer place-items-center rounded-full bg-foreground text-background transition-opacity',
          selected || selecting ? 'opacity-100' : 'opacity-0 group-hover/card:opacity-100',
        )}
        onClick={(e) => {
          e.stopPropagation()
          onSelect()
        }}
        type="button"
      >
        <Check aria-hidden className="size-4" strokeWidth={3} />
      </button>
      {!trashed && note.canEdit && (
        <button
          className={cn(
            iconButton,
            'absolute end-1 top-1 z-10 transition-opacity',
            note.images.length && 'bg-black/30 text-white hover:bg-black/50',
            note.pinned ? 'opacity-90' : 'opacity-0 group-hover/card:opacity-75',
          )}
          onClick={(e) => {
            e.stopPropagation()
            actions.onPin()
          }}
          title={t(note.pinned ? 'keep.unpin' : 'keep.pin')}
          type="button"
        >
          {note.pinned ? (
            <PinOff aria-hidden className="size-[18px]" />
          ) : (
            <Pin aria-hidden className="size-[18px]" />
          )}
        </button>
      )}
      <ImageGrid images={note.images} rounded />
      <DrawingPreview drawing={note.drawing} square />
      <div
        className={cn(
          'flex flex-col gap-3 px-4 pt-3 pb-2',
          !note.images.length && !note.drawing && 'min-h-[3.5rem]',
        )}
      >
        {note.title && (
          <h3 className="pe-6 text-base leading-6 font-medium break-words" dir={dir}>
            {note.title}
          </h3>
        )}
        {note.isList ? (
          <ChecklistPreview
            items={note.items}
            onToggle={note.canEdit && !trashed ? actions.onToggleItem : undefined}
          />
        ) : (
          note.content && (
            <Linkified className="line-clamp-[12] text-sm leading-6" text={note.content} />
          )
        )}
        {empty && <p className="text-lg opacity-60">{t('keep.emptyNote')}</p>}
        <NoteChips
          labels={labels}
          me={me}
          note={note}
          onLabelClick={onLabelClick}
          people={colleagues}
        />
      </div>
      {links.length > 0 && (
        <div className="flex flex-col">
          {links.map((l) => (
            <LinkCard key={l.url} link={l} />
          ))}
        </div>
      )}
      <div
        className={cn(
          'px-1.5 py-1 transition-opacity',
          selecting
            ? 'pointer-events-none opacity-0'
            : 'opacity-0 group-focus-within/card:opacity-100 group-hover/card:opacity-100 has-[[data-state=open]]:opacity-100',
        )}
      >
        <NoteToolbar
          colleagues={colleagues}
          isList={note.isList}
          labels={labels}
          mode="card"
          note={note}
          onArchive={actions.onArchive}
          onColor={actions.onColor}
          onCopy={actions.onCopy}
          onCreateLabel={actions.onCreateLabel}
          onDeleteForever={actions.onDeleteForever}
          onImages={actions.onImages}
          onLabels={actions.onLabels}
          onReminder={actions.onReminder}
          onRestore={actions.onRestore}
          onShares={actions.onShares}
          onToggleList={actions.onToggleList}
          onTrash={actions.onTrash}
        />
      </div>
    </article>
  )
}
