'use client'

import { useEffect, useState } from 'react'

import type { CommentDraft } from './comments/TaskComments'
import type { Attachment } from './mediaUpload'

/**
 * Unsaved card edits kept in this browser, so a card closed by accident (or a tab closed) can be
 * picked up again. One draft per user and card; a new card's draft is kept per project.
 */
export type CardFormDraft = {
  approvers: number[]
  assignees: number[]
  checklist: null | { id?: string; title: string }
  /** Absent in drafts kept before cards had dependencies. */
  deps?: number[]
  description: string
  due: null | string
  files: Attachment[]
  itemDraft: string
  items: { done: boolean; id?: string; text: string }[]
  labels: number[]
  priority: string
  difficulty?: string
  /** Absent in drafts kept before cards had a start date. */
  start?: null | string
  status: string
  title: string
}

export type CardDraft = {
  /** An unsent comment (open cards only). */
  comment?: CommentDraft
  /** The card's fields; absent when only an unsent comment is kept. */
  form?: CardFormDraft
  savedAt: string
}

const PREFIX = 'taskban-draft:'
const EVENT = 'taskban-drafts'

export const draftKey = (meId: number, target: { projectId: number } | { taskId: number }) =>
  'taskId' in target
    ? `${PREFIX}${meId}:task:${target.taskId}`
    : `${PREFIX}${meId}:new:${target.projectId}`

export const readDraft = (key: string): CardDraft | null => {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const draft = JSON.parse(raw) as CardDraft
    return draft && typeof draft.savedAt === 'string' && (draft.form || draft.comment) ? draft : null
  } catch {
    return null
  }
}

export const writeDraft = (key: string, draft: Omit<CardDraft, 'savedAt'>) => {
  try {
    window.localStorage.setItem(key, JSON.stringify({ ...draft, savedAt: new Date().toISOString() }))
    window.dispatchEvent(new Event(EVENT))
    return true
  } catch {
    return false
  }
}

export const removeDraft = (key: string) => {
  try {
    if (window.localStorage.getItem(key) === null) return
    window.localStorage.removeItem(key)
    window.dispatchEvent(new Event(EVENT))
  } catch {
    // Storage unavailable: nothing was kept either.
  }
}

/** Ids of the cards this user has a draft for (and whether a new-card draft waits in the project). */
const scan = (meId: number, projectId: number) => {
  const tasks = new Set<number>()
  let hasNew = false
  try {
    const mine = `${PREFIX}${meId}:`
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (!key?.startsWith(mine)) continue
      const rest = key.slice(mine.length)
      if (rest === `new:${projectId}`) hasNew = true
      else if (rest.startsWith('task:')) {
        const id = Number(rest.slice(5))
        if (Number.isInteger(id)) tasks.add(id)
      }
    }
  } catch {
    // No storage: no drafts.
  }
  return { hasNew, tasks }
}

/** The board's view of the user's drafts, kept current as drafts are saved or dropped. */
export const useCardDrafts = (meId: number, projectId: number) => {
  const [drafts, setDrafts] = useState<{ hasNew: boolean; tasks: Set<number> }>(() => ({
    hasNew: false,
    tasks: new Set(),
  }))
  useEffect(() => {
    const refresh = () => setDrafts(scan(meId, projectId))
    refresh()
    window.addEventListener(EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [meId, projectId])
  return drafts
}
