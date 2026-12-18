'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * Per-viewer board preferences kept in localStorage. The project toolbar and the board are
 * separate components, so a change is broadcast with a window event and every reader re-renders.
 * Storage may be blocked (private mode): then the choice lasts for this visit only.
 */
const EVENT = 'taskban:board-pref'
const memory = new Map<string, string>()

const read = (key: string): null | string => {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null
  } catch {
    return memory.get(key) ?? null
  }
}

const write = (key: string, value: string) => {
  memory.set(key, value)
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage blocked: kept in memory only.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: key }))
}

const subscribe = (onChange: () => void) => {
  const handler = () => onChange()
  window.addEventListener(EVENT, handler)
  window.addEventListener('storage', handler)
  return () => {
    window.removeEventListener(EVENT, handler)
    window.removeEventListener('storage', handler)
  }
}

/** A boolean preference; `fallback` is also what the server renders. */
export const useBoolPref = (key: string, fallback: boolean) => {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const raw = read(key)
      return raw === null ? fallback : raw === '1'
    },
    () => fallback,
  )
  const set = useCallback((next: boolean) => write(key, next ? '1' : '0'), [key])
  return [value, set] as const
}

/** Completion percentage in each column header, per project. Shown by default. */
export const useShowProgress = (projectId: number) => useBoolPref(`taskban:board-progress:${projectId}`, true)

/** Label names written inside the colour tags on the cards, per project. Hidden by default. */
export const useShowTagNames = (projectId: number) =>
  useBoolPref(`taskban:board-tag-names:${projectId}`, false)

/** Archived cards in one status column of one project. Hidden by default. */
export const useShowArchived = (projectId: number, status: string) =>
  useBoolPref(`taskban:column-show-archived:${projectId}:${status}`, false)

/** Cover images on the cards, for every project. Shown by default. */
export const useShowCovers = () => useBoolPref('taskban:board-covers', true)
