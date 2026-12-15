'use client'

import React from 'react'

import { splitLinks } from '@/components/links/LinkText'
import { Avatar } from '@/components/shell/Avatar'

import { withEmojis } from './emoji'

type Mentionable = { avatarUrl: null | string; display: string; id: number; name: null | string }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A mentioned file is written `[name](address)`: shown as its name, as a link. */
export const FILE_LINK_RE = /\[([^\]\n]{1,200})\]\((\/[^\s)]+|https?:\/\/[^\s)]+)\)/g

type Props = { members: Mentionable[]; mentions: number[]; text: string }

/**
 * Comment text with emojis drawn as images and each mention as a small badge: the person's avatar
 * and name (their number when they have none) instead of `@…`. With `links`, web addresses are
 * clickable (not inside a button, such as a quoted reply).
 */
export const MentionText: React.FC<Props & { links?: boolean }> = ({ links, ...props }) => {
  if (!links) return <Mentions {...props} text={props.text.replace(FILE_LINK_RE, '$1')} />
  return (
    <>
      {splitFiles(props.text).map((piece) =>
        piece.href ? (
          <a
            className="text-primary underline underline-offset-2"
            href={piece.href}
            key={`f${piece.start}`}
            rel="noopener noreferrer nofollow"
            target="_blank"
          >
            {piece.text}
          </a>
        ) : (
          <PlainLinks {...props} key={`t${piece.start}`} text={piece.text} />
        ),
      )}
    </>
  )
}

/** The text cut into plain runs and mentioned files. */
const splitFiles = (text: string) => {
  const out: { href?: string; start: number; text: string }[] = []
  let last = 0
  for (const m of text.matchAll(FILE_LINK_RE)) {
    const start = m.index ?? 0
    if (start > last) out.push({ start: last, text: text.slice(last, start) })
    out.push({ href: m[2], start, text: m[1]! })
    last = start + m[0].length
  }
  if (last < text.length) out.push({ start: last, text: text.slice(last) })
  return out
}

const PlainLinks: React.FC<Props> = (props) => {
  return (
    <>
      {splitLinks(props.text).map((part) =>
        part.url ? (
          <a
            className="text-primary underline underline-offset-2"
            dir="ltr"
            href={part.text}
            key={part.start}
            rel="noopener noreferrer nofollow"
            target="_blank"
          >
            {part.text}
          </a>
        ) : (
          <Mentions {...props} key={part.start} text={part.text} />
        ),
      )}
    </>
  )
}

const Mentions: React.FC<Props> = ({ members, mentions, text }) => {
  const mentioned = members
    .filter((m) => mentions.includes(m.id))
    // Longest first, so "@Sara Ahmadi" is not read as "@Sara".
    .sort((a, b) => b.display.length - a.display.length)
  if (!mentioned.length) return <>{withEmojis(text)}</>
  const re = new RegExp(`(@(?:${mentioned.map((m) => escapeRe(m.display)).join('|')}))`, 'g')
  return (
    <>
      {text.split(re).map((part, i) => {
        if (!(i % 2)) return <React.Fragment key={i}>{withEmojis(part, `p${i}`)}</React.Fragment>
        const person = mentioned.find((m) => `@${m.display}` === part)!
        return (
          <span
            className="mx-0.5 inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 py-px ps-0.5 pe-2 align-middle text-xs leading-5 font-semibold text-primary"
            key={i}
          >
            <Avatar
              className="size-4 [&>span]:text-[0.5rem]"
              id={person.id}
              name={person.name}
              src={person.avatarUrl}
            />
            <bdi className="truncate" dir={person.name ? undefined : 'ltr'}>
              {person.name || person.display}
            </bdi>
          </span>
        )
      })}
    </>
  )
}
