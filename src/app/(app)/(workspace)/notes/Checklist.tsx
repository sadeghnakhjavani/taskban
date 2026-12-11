'use client'

import { ChevronDown, GripVertical, Plus, X } from 'lucide-react'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { NoteItem } from '@/lib/noteTypes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { Linkified } from '@/components/links/LinkText'

export const newItemId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

export const CheckBox: React.FC<{ checked: boolean; disabled?: boolean; onToggle: () => void }> = ({ checked, disabled, onToggle }) => (
  <button
    aria-checked={checked}
    className={cn(
      'mt-[3px] grid size-[18px] shrink-0 place-items-center rounded-[3px] border-2 border-current opacity-70 transition-opacity',
      !disabled && 'cursor-pointer hover:opacity-100',
    )}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation()
      onToggle()
    }}
    role="checkbox"
    type="button"
  >
    {checked && (
      <svg aria-hidden className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
        <path d="M5 12l5 5L20 7" />
      </svg>
    )}
  </button>
)

const ItemInput: React.FC<{
  inputRef: (el: HTMLTextAreaElement | null) => void // eslint-disable-line no-unused-vars
  onBackspaceEmpty: () => void
  onEnter: (caret: number) => void // eslint-disable-line no-unused-vars
  onTab: (back: boolean) => boolean // eslint-disable-line no-unused-vars
  onText: (text: string) => void // eslint-disable-line no-unused-vars
  readOnly?: boolean
  done: boolean
  text: string
}> = ({ done, inputRef, onBackspaceEmpty, onEnter, onTab, onText, readOnly, text }) => {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text])
  return (
    <textarea
      className={cn(
        'block min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-sm leading-6 outline-none',
        done && 'line-through opacity-60',
      )}
      dir={text ? 'auto' : undefined}
      onChange={(e) => onText(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault()
          onEnter(e.currentTarget.selectionStart)
        } else if (e.key === 'Backspace' && !e.currentTarget.value) {
          e.preventDefault()
          onBackspaceEmpty()
        } else if (e.key === 'Tab' && onTab(e.shiftKey)) e.preventDefault()
      }}
      readOnly={readOnly}
      ref={(el) => {
        ref.current = el
        inputRef(el)
      }}
      rows={1}
      value={text}
    />
  )
}

/** Keep's checklist editor: open items, a "+ List item" row and a collapsible "Completed items" group. */
export const ChecklistEditor: React.FC<{
  autoFocus?: boolean
  items: NoteItem[]
  onItems: (items: NoteItem[]) => void // eslint-disable-line no-unused-vars
  readOnly?: boolean
}> = ({ autoFocus, items, onItems, readOnly }) => {
  const { digits, t } = useI18n()
  const inputs = useRef(new Map<string, HTMLTextAreaElement>())
  const [focusId, setFocusId] = useState<null | string>(null)
  const [showDone, setShowDone] = useState(true)
  const [drag, setDrag] = useState<null | string>(null)
  const newRow = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus && !items.length) newRow.current?.focus()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focusId) return
    const el = inputs.current.get(focusId)
    if (el) {
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    } else newRow.current?.focus()
    setFocusId(null)
  }, [focusId, items])

  const open = items.filter((i) => !i.done)
  const done = items.filter((i) => i.done)

  /** Tab / Shift+Tab walk the rows as they are shown (open items, the new row, completed ones). */
  const order = [...open.map((i) => i.id), ...(readOnly ? [] : ['__new']), ...(showDone ? done.map((i) => i.id) : [])]
  const tab = (from: string, back: boolean) => {
    const to = order[order.indexOf(from) + (back ? -1 : 1)]
    const el = to === '__new' ? newRow.current : to ? inputs.current.get(to) : null
    if (!el) return false
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    return true
  }

  const set = (id: string, patch: Partial<NoteItem>) => onItems(items.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  const remove = (id: string) => onItems(items.filter((i) => i.id !== id))

  const enter = (item: NoteItem, caret: number) => {
    const next: NoteItem = { done: false, id: newItemId(), text: item.text.slice(caret) }
    const index = items.findIndex((i) => i.id === item.id)
    const copy = [...items]
    copy.splice(index, 1, { ...item, text: item.text.slice(0, caret) }, next)
    onItems(copy)
    setFocusId(next.id)
  }

  const backspace = (item: NoteItem) => {
    const list = item.done ? done : open
    const at = list.findIndex((i) => i.id === item.id)
    remove(item.id)
    setFocusId(list[at - 1]?.id ?? list[at + 1]?.id ?? '__new')
  }

  const dropOn = (target: NoteItem) => {
    if (!drag || drag === target.id) return
    const moving = items.find((i) => i.id === drag)
    if (!moving) return
    const rest = items.filter((i) => i.id !== drag)
    rest.splice(rest.findIndex((i) => i.id === target.id), 0, moving)
    onItems(rest)
  }

  const row = (item: NoteItem) => (
    <li
      className={cn('group/item relative flex items-start gap-2 py-0.5 ps-1 pe-8', drag === item.id && 'opacity-40')}
      key={item.id}
      onDragOver={(e) => drag && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        dropOn(item)
        setDrag(null)
      }}
    >
      {!readOnly && !item.done ? (
        <span
          className="mt-0.5 -ms-1 cursor-grab opacity-0 transition-opacity group-hover/item:opacity-60"
          draggable
          onDragEnd={() => setDrag(null)}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move'
            setDrag(item.id)
          }}
        >
          <GripVertical aria-hidden className="size-4" />
        </span>
      ) : (
        <span className="w-3" />
      )}
      <CheckBox checked={item.done} disabled={readOnly} onToggle={() => set(item.id, { done: !item.done })} />
      <ItemInput
        done={item.done}
        inputRef={(el) => (el ? inputs.current.set(item.id, el) : inputs.current.delete(item.id))}
        onBackspaceEmpty={() => backspace(item)}
        onEnter={(caret) => enter(item, caret)}
        onTab={(back) => tab(item.id, back)}
        onText={(text) => set(item.id, { text })}
        readOnly={readOnly}
        text={item.text}
      />
      {!readOnly && (
        <button
          aria-label={t('keep.deleteItem')}
          className="absolute end-1 top-0.5 grid size-6 cursor-pointer place-items-center rounded-full opacity-0 transition-opacity group-focus-within/item:opacity-70 group-hover/item:opacity-70 hover:bg-black/10 dark:hover:bg-white/10"
          onClick={() => remove(item.id)}
          type="button"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </li>
  )

  return (
    <div className="flex flex-col">
      <ul className="flex flex-col">{open.map(row)}</ul>
      {!readOnly && (
        <label className="flex items-center gap-2 border-y border-transparent py-1 ps-4 text-sm focus-within:border-black/10 dark:focus-within:border-white/10">
          <Plus aria-hidden className="size-[18px] opacity-60" />
          <input
            className="min-w-0 flex-1 bg-transparent leading-6 outline-none placeholder:text-current placeholder:opacity-60"
            onChange={(e) => {
              if (!e.target.value) return
              const item: NoteItem = { done: false, id: newItemId(), text: e.target.value }
              const lastOpen = open.length ? items.findIndex((i) => i.id === open[open.length - 1]!.id) + 1 : 0
              const copy = [...items]
              copy.splice(lastOpen, 0, item)
              onItems(copy)
              setFocusId(item.id)
            }}
            onKeyDown={(e) => e.key === 'Tab' && tab('__new', e.shiftKey) && e.preventDefault()}
            placeholder={t('keep.listItem')}
            ref={newRow}
            value=""
          />
        </label>
      )}
      {done.length > 0 && (
        <div className="mt-1 border-t border-black/10 pt-1 dark:border-white/10">
          <button
            className="flex cursor-pointer items-center gap-2 py-1.5 ps-3 text-sm opacity-75 hover:opacity-100"
            onClick={() => setShowDone((v) => !v)}
            type="button"
          >
            <ChevronDown aria-hidden className={cn('size-4 transition-transform', !showDone && '-rotate-90 rtl:rotate-90')} />
            {t(done.length === 1 ? 'keep.completedOne' : 'keep.completed', { n: digits(String(done.length)) })}
          </button>
          {showDone && <ul className="flex flex-col">{done.map(row)}</ul>}
        </div>
      )}
    </div>
  )
}

/** The checklist as a card shows it: open items, then a count of completed ones. */
export const ChecklistPreview: React.FC<{
  items: NoteItem[]
  onToggle?: (id: string) => void // eslint-disable-line no-unused-vars
}> = ({ items, onToggle }) => {
  const { digits, t } = useI18n()
  const open = items.filter((i) => !i.done)
  const done = items.filter((i) => i.done)

  const shown = open.slice(0, 10)
  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col gap-1">
        {shown.map((item) => (
          <li className="flex items-start gap-2.5" key={item.id}>
            <CheckBox checked={false} disabled={!onToggle} onToggle={() => onToggle?.(item.id)} />
            <Linkified className="min-w-0 flex-1 text-sm leading-6" text={item.text} />
          </li>
        ))}
      </ul>
      {open.length > shown.length && <span className="ps-7 text-sm opacity-60">…</span>}
      {done.length > 0 && (
        <div className="mt-1 flex items-center gap-2 border-t border-black/10 pt-2 text-sm opacity-70 dark:border-white/10">
          <ChevronDown aria-hidden className="size-4 -rotate-90 rtl:rotate-90" />
          {t(done.length === 1 ? 'keep.completedOne' : 'keep.completed', { n: digits(String(done.length)) })}
        </div>
      )}
    </div>
  )
}
