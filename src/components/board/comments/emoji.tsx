'use client'

import emojiRegex from 'emoji-regex'
import { Smile } from 'lucide-react'
import dynamic from 'next/dynamic'
import React, { useState } from 'react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/providers/I18n'
import { useTheme } from '@/providers/Theme'

/**
 * Emojis are drawn as Apple's images, as Telegram does, so they look the same on every system.
 * They come from jsDelivr (emoji-datasource-apple); set `NEXT_PUBLIC_EMOJI_BASE_URL` to serve
 * the `img/apple/64/` folder from elsewhere (e.g. self-hosted).
 */
const EMOJI_BASE =
  process.env.NEXT_PUBLIC_EMOJI_BASE_URL ||
  'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64/'

export const emojiUrl = (unified: string) => `${EMOJI_BASE}${unified.toLowerCase()}.png`

/** "👍🏽" → "1f44d-1f3fd" (the image file name). */
const unifiedOf = (emoji: string) =>
  [...emoji].map((c) => c.codePointAt(0)!.toString(16).padStart(4, '0')).join('-')

/** One emoji as an image; the system's own glyph if the image is missing. */
const EmojiImage: React.FC<{ emoji: string }> = ({ emoji }) => {
  const [failed, setFailed] = useState(false)
  if (failed) return <>{emoji}</>
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={emoji}
      className="inline-block size-[1.3em] align-[-0.3em]"
      draggable={false}
      loading="lazy"
      onError={() => setFailed(true)}
      src={emojiUrl(unifiedOf(emoji))}
    />
  )
}

/** Text with its emojis drawn as images (copying still copies the characters, via `alt`). */
export const withEmojis = (text: string, keyPrefix = ''): React.ReactNode[] => {
  const out: React.ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(emojiRegex())) {
    const at = match.index ?? 0
    if (at > last) out.push(text.slice(last, at))
    out.push(<EmojiImage key={`${keyPrefix}e${at}`} emoji={match[0]} />)
    last = at + match[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

// The picker (and its emoji list) loads only when it is first opened.
const Picker = dynamic(() => import('emoji-picker-react'), {
  ssr: false,
  loading: () => <div className="h-[22rem] w-[20rem]" />,
})

/** The smiley button: opens the picker; a chosen emoji goes to `onPick`. */
export const EmojiButton: React.FC<{
  disabled?: boolean
  onPick: (emoji: string) => void // eslint-disable-line no-unused-vars
}> = ({ disabled, onPick }) => {
  const { dir, locale, t } = useI18n()
  const { theme } = useTheme()
  const [open, setOpen] = useState(false)
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={t('comments.emoji')}
        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-primary disabled:cursor-default disabled:opacity-40"
        disabled={disabled}
        title={t('comments.emoji')}
        type="button"
      >
        <Smile aria-hidden className="size-5" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-auto overflow-hidden p-0"
        dir={dir}
        onEscapeKeyDown={(e) => e.stopPropagation()}
        side="top"
      >
        {open && (
          <Picker
            autoFocusSearch={false}
            emojiStyle={'apple' as never}
            getEmojiUrl={(unified) => emojiUrl(unified)}
            height={360}
            lazyLoadEmojis
            onEmojiClick={(data) => onPick(data.emoji)}
            previewConfig={{ showPreview: false }}
            searchPlaceholder={locale === 'fa' ? 'جست‌وجو' : 'Search'}
            skinTonesDisabled={false}
            theme={(theme === 'dark' ? 'dark' : 'light') as never}
            width={320}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}
