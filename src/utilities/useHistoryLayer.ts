'use client'

import { useEffect, useRef } from 'react'

type State = Record<string, unknown> | null

/** Keys of the layers that pushed an entry, oldest first. */
const stack: string[] = []
/** Layers closed by a button while another one sat above them: their entry is still in the history. */
const dead = new Set<string>()

const inState = (key: string) => Boolean((window.history.state as State)?.[key])

/**
 * Gives an overlay (an open note, a dialog, a drawer…) its own browser-history entry, so the
 * browser's Back button and the phone's back gesture close that overlay — and only that one — instead
 * of leaving the page. `onBack` runs when Back is pressed; it should save and close.
 *
 * Layers nest: each entry keeps the keys of the ones under it, so Back pops the top layer only.
 * Closed some other way (a button, Escape), the layer takes its entry back off the history itself —
 * but only when its entry is the newest one. A layer closed while another was opened on top of it
 * (a picker that hands over to a form) is left in the history as "dead" and skipped over when the
 * layers above it go; popping it from underneath would close the new overlay.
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
    dead.delete(key)
    if (!pushed.current) {
      pushed.current = true
      const old = stack.indexOf(key)
      if (old !== -1) stack.splice(old, 1)
      stack.push(key)
      window.history.pushState({ ...(window.history.state ?? {}), [key]: true }, '')
    }

    /** Takes our entry off the stack, plus any dead ones right under it; returns how many to go back. */
    const release = () => {
      const at = stack.lastIndexOf(key)
      if (at === -1) return 0
      let from = at
      while (from > 0 && dead.has(stack[from - 1]!)) from--
      for (const k of stack.splice(from)) dead.delete(k)
      return at - from + 1
    }

    const onPop = (e: PopStateEvent) => {
      if (!pushed.current || (e.state as State)?.[key]) return
      pushed.current = false
      // Back already removed our entry; remove the dead ones that were under it too.
      const extra = release() - 1
      onBackRef.current()
      if (extra > 0) window.history.go(-extra)
      // Back may not close the overlay (it asked about unsaved changes, say): give it its entry
      // back, so the next Back is again its own.
      window.setTimeout(() => {
        if (!openRef.current || pushed.current) return
        pushed.current = true
        stack.push(key)
        window.history.pushState({ ...(window.history.state ?? {}), [key]: true }, '')
      }, 150)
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
        if (!inState(key)) {
          // A navigation replaced the state: nothing of ours is left to remove.
          const at = stack.indexOf(key)
          if (at !== -1) stack.splice(at, 1)
          dead.delete(key)
          return
        }
        // Another layer sits on top of ours: leave the entry, it goes with the ones above.
        if (stack.slice(stack.lastIndexOf(key) + 1).some(inState)) {
          dead.add(key)
          return
        }
        const back = release()
        if (back > 0) window.history.go(-back)
      }, 200)
    }
  }, [key, open])
}
