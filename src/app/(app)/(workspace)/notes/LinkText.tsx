'use client'

import { ExternalLink, Globe, MoreVertical } from 'lucide-react'
import React, { useLayoutEffect, useRef, useState } from 'react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { NoteLink } from '@/lib/noteTypes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'
import { textDir } from '@/utilities/textDir'

type Part = { end: number; start: number; text: string; url: boolean }

const URL_RE = /\bhttps?:\/\/[^\s<>"'«»]+/gi

/** The text cut into plain runs and links (same rule as the server's link finder). */
export const splitLinks = (text: string): Part[] => {
  const parts: Part[] = []
  let last = 0
  for (const match of text.matchAll(URL_RE)) {
    const url = match[0].replace(/[.,;:!?،؛)\]}]+$/u, '')
    const start = match.index ?? 0
    if (start > last) parts.push({ end: start, start: last, text: text.slice(last, start), url: false })
    parts.push({ end: start + url.length, start, text: url, url: true })
    last = start + url.length
  }
  if (last < text.length) parts.push({ end: text.length, start: last, text: text.slice(last), url: false })
  return parts
}

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** Read-only text with clickable links (cards). */
export const Linkified: React.FC<{ className?: string; text: string }> = ({ className, text }) => (
  <div className={cn('break-words whitespace-pre-wrap', className)} dir="auto">
    {splitLinks(text).map((part) =>
      part.url ? (
        <a
          className="text-current underline underline-offset-2"
          dir="ltr"
          href={part.text}
          key={part.start}
          onClick={(e) => e.stopPropagation()}
          rel="noopener noreferrer nofollow"
          target="_blank"
        >
          {part.text}
        </a>
      ) : (
        <React.Fragment key={part.start}>{part.text}</React.Fragment>
      ),
    )}
  </div>
)

const autoSize = (el: HTMLTextAreaElement | null) => {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

/**
 * A growing textarea whose links are underlined while typing; with the caret in a link an
 * "Open link" chip shows under it (as in Keep). A mirror under a transparent textarea draws the text.
 */
export const LinkTextarea = React.forwardRef<
  HTMLTextAreaElement,
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & {
    onValue: (value: string) => void // eslint-disable-line no-unused-vars
    value: string
  }
>(({ className, onValue, value, ...props }, outer) => {
  const { t } = useI18n()
  const inner = useRef<HTMLTextAreaElement | null>(null)
  const active = useRef<HTMLSpanElement | null>(null)
  const [caret, setCaret] = useState<null | number>(null)
  const [chip, setChip] = useState<null | { left: number; top: number; url: string }>(null)

  useLayoutEffect(() => autoSize(inner.current), [value])

  const parts = splitLinks(value)
  const dir = textDir(value)
  const current = caret === null ? null : parts.find((p) => p.url && caret >= p.start && caret <= p.end)

  useLayoutEffect(() => {
    const span = active.current
    if (!current || !span) return setChip(null)
    setChip({ left: span.offsetLeft, top: span.offsetTop + span.offsetHeight + 4, url: current.text })
  }, [current?.start, current?.text, value]) // eslint-disable-line react-hooks/exhaustive-deps

  const track = () => setCaret(inner.current && document.activeElement === inner.current ? inner.current.selectionStart : null)
  const shared = 'w-full break-words whitespace-pre-wrap [overflow-wrap:anywhere]'

  return (
    <div className="relative">
      <div aria-hidden className={cn(shared, 'pointer-events-none absolute inset-0', className)} dir={dir}>
        {parts.map((part) =>
          part.url ? (
            <span className="underline underline-offset-2" key={part.start} ref={part === current ? active : undefined}>
              {part.text}
            </span>
          ) : (
            <React.Fragment key={part.start}>{part.text}</React.Fragment>
          ),
        )}
        {'\n '}
      </div>
      <textarea
        {...props}
        className={cn(
          shared,
          'relative block resize-none overflow-hidden bg-transparent text-transparent caret-foreground outline-none selection:bg-primary/30 selection:text-transparent placeholder:text-muted-foreground',
          className,
        )}
        dir={dir}
        onBlur={(e) => {
          setCaret(null)
          props.onBlur?.(e)
        }}
        onChange={(e) => {
          onValue(e.target.value)
          setCaret(e.target.selectionStart)
        }}
        onClick={track}
        onFocus={(e) => {
          track()
          props.onFocus?.(e)
        }}
        onKeyUp={track}
        ref={(el) => {
          inner.current = el
          if (typeof outer === 'function') outer(el)
          else if (outer) outer.current = el
        }}
        rows={1}
        value={value}
      />
      {chip && (
        <a
          className="absolute z-10 inline-flex items-center gap-2 rounded-md bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg ring-1 ring-border"
          href={chip.url}
          onMouseDown={(e) => e.preventDefault()}
          rel="noopener noreferrer nofollow"
          style={{ left: chip.left, top: chip.top }}
          target="_blank"
        >
          <ExternalLink aria-hidden className="size-4" />
          {t('keep.openLink')}
        </a>
      )}
    </div>
  )
})
LinkTextarea.displayName = 'LinkTextarea'

/** A link's preview card (Keep's "rich link"). In the editor it has a menu to remove it. */
export const LinkCard: React.FC<{ editor?: boolean; link: NoteLink; onRemove?: () => void }> = ({ editor, link, onRemove }) => {
  const { dir, t } = useI18n()
  const [broken, setBroken] = useState(false)
  const host = link.siteName || hostOf(link.url)
  return (
    <div className={cn('group/link relative flex items-stretch overflow-hidden', editor ? 'rounded-lg bg-black/[.06] dark:bg-white/[.06]' : 'border-t border-black/10 dark:border-white/10')}>
      <a
        className="flex min-w-0 flex-1 items-center gap-3 p-2 pe-9 transition-colors hover:bg-black/[.04] dark:hover:bg-white/[.04]"
        href={link.url}
        onClick={(e) => e.stopPropagation()}
        rel="noopener noreferrer nofollow"
        target="_blank"
        title={link.url}
      >
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-md bg-black/10 dark:bg-white/10">
          {link.image && !broken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="" className="size-full object-cover" loading="lazy" onError={() => setBroken(true)} referrerPolicy="no-referrer" src={link.image} />
          ) : (
            <Globe aria-hidden className="size-6 opacity-60" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-5 font-medium" dir="auto">
            {link.title || hostOf(link.url)}
          </span>
          <span className="mt-0.5 block truncate text-xs opacity-70" dir="auto">
            {host}
          </span>
        </span>
      </a>
      {editor && onRemove ? (
        <DropdownMenu dir={dir}>
          <DropdownMenuTrigger
            aria-label={t('keep.more')}
            className="absolute end-1 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full opacity-80 hover:bg-black/10 dark:hover:bg-white/10"
          >
            <MoreVertical aria-hidden className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onRemove}>{t('keep.removePreview')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <ExternalLink aria-hidden className="pointer-events-none absolute end-2 top-2 size-3.5 opacity-0 transition-opacity group-hover/link:opacity-70" />
      )}
    </div>
  )
}
