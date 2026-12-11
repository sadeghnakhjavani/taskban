'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * Which public-link dialog is open, kept outside React state: saving a link refreshes the list and
 * its rows are rebuilt, and a dialog held in a row's own state would close with them.
 */
let openKey: null | string = null
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export const useLinkDialog = (key: string): [boolean, (open: boolean) => void] => {
  const open = useSyncExternalStore(
    subscribe,
    () => openKey === key,
    () => false,
  )
  const set = useCallback(
    (next: boolean) => {
      if (next) openKey = key
      else if (openKey === key) openKey = null
      listeners.forEach((fn) => fn())
    },
    [key],
  )
  return [open, set]
}
