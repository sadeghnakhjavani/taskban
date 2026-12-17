'use client'

import { useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'

import { CardLauncher } from './CardLauncher'

/** The card a link points to: `/task/<id>` or `/projects/<id>?card=<id>`; 0 for any other link. */
export const cardOfLink = (url: URL) => {
  const own = /^\/task\/(\d+)$/.exec(url.pathname)
  if (own) return Number(own[1])
  return /^\/projects\/\d+$/.test(url.pathname) ? Number(url.searchParams.get('card')) || 0 : 0
}

/**
 * Opens every card link of the app over the page the user is on, instead of going to the board.
 * The hrefs stay real, so a new tab (middle or modified click) still works.
 */
export const CardLinkOverlay: React.FC = () => {
  const router = useRouter()
  const [taskId, setTaskId] = useState<null | number>(null)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element).closest?.('a[href]')
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download')) return
      if (link.isContentEditable) return
      const url = new URL(link.href, window.location.href)
      const id = url.origin === window.location.origin ? cardOfLink(url) : 0
      if (!id) return
      // Next's <Link> leaves a prevented click alone.
      event.preventDefault()
      // A comment link: the card's comments read the anchor from the address.
      if (url.hash) window.history.replaceState(window.history.state, '', url.hash)
      setTaskId(id)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  if (taskId === null) return null
  return (
    <CardLauncher
      key={taskId}
      onClose={() => {
        if (window.location.hash.startsWith('#comment-'))
          window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
        setTaskId(null)
        router.refresh()
      }}
      taskId={taskId}
    />
  )
}
