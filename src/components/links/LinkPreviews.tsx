'use client'

import React, { useEffect, useState } from 'react'

import type { NoteLink } from '@/lib/noteTypes'
import { cn } from '@/utilities/cn'

import { LinkCard, splitLinks } from './LinkText'

const MAX_LINKS = 6

/** One request per address while the page is open. */
const cache = new Map<string, Promise<NoteLink | null>>()

const preview = (url: string) => {
  let found = cache.get(url)
  if (!found) {
    found = fetch(`/next/link-preview?url=${encodeURIComponent(url)}`)
      .then((res) => (res.ok ? (res.json() as Promise<NoteLink>) : null))
      .catch(() => null)
      .then((link) => {
        // A failed request is asked again next time.
        if (!link) cache.delete(url)
        return link
      })
    cache.set(url, found)
  }
  return found
}

const linksIn = (text: string) =>
  [...new Set(splitLinks(text).flatMap((part) => (part.url ? [part.text] : [])))].slice(
    0,
    MAX_LINKS,
  )

/**
 * A preview card under a text for each web address in it. Nothing is stored: the server reads the
 * page when asked (`/next/link-preview`). `delay` waits for typing to pause.
 */
export const LinkPreviews: React.FC<{ className?: string; delay?: number; text: string }> = ({
  className,
  delay = 0,
  text,
}) => {
  // One string, so typing around the addresses does not ask again.
  const urls = linksIn(text).join('\n')
  const [links, setLinks] = useState<NoteLink[]>([])

  useEffect(() => {
    if (!urls) return setLinks([])
    let live = true
    const timer = setTimeout(
      () =>
        void Promise.all(urls.split('\n').map(preview)).then(
          (found) => live && setLinks(found.filter((link): link is NoteLink => Boolean(link))),
        ),
      delay,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [urls, delay])

  if (!urls || !links.length) return null
  return (
    <ul className={cn('flex flex-col gap-1.5', className)}>
      {links.map((link) => (
        <li key={link.url}>
          <LinkCard editor link={link} />
        </li>
      ))}
    </ul>
  )
}
