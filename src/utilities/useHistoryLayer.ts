'use client'

import { useEffect, useRef } from 'react'

/**
 * Gives an overlay (an open note, the handwriting paper…) its own browser-history entry, so the
 * browser's Back button and the phone's back gesture close that overlay — and only that one — instead
 * of leaving the page. `onBack` runs when Back is pressed; it should save and close.
 *
 * Layers nest: each entry keeps the keys of the ones under it, so Back pops the top layer only.
 * Closed some other way (a button, Escape), the layer takes its entry back off the history itself.
 */
export const useHistoryLayer = (key: string, open: boolean, onBack: () => void) => {
  const onBackRef = useRef(onBack)
  onBackRef.current = onBack
  const openRef = useRef(open)
  openRef.current = open
  /** Our entry is in the history. */
  const pushed = useRef(false)

  useEffect(() => {
    if (!open) return
    openRef.current = true
    if (!pushed.current) {
      pushed.current = true
      window.history.pushState({ ...(window.history.state ?? {}), [key]: true }, '')
    }
    const onPop = (e: PopStateEvent) => {
      if (!pushed.current || (e.state as Record<string, unknown> | null)?.[key]) return
      pushed.current = false
      onBackRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      openRef.current = false
      // Closed without Back: drop our entry. Later, so a remount in development keeps it, and so a
      // dialog that closes and then navigates (router.push) has pushed its new page by then: that
      // replaces the history state, so the check below sees our key gone and leaves the new page be.
      setTimeout(() => {
        if (openRef.current || !pushed.current) return
        pushed.current = false
        if ((window.history.state as Record<string, unknown> | null)?.[key]) window.history.back()
      }, 200)
    }
  }, [key, open])
}
