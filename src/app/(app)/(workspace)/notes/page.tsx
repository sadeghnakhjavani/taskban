import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { purgeOldTrash, toNoteDTO } from '@/lib/notes'
import { getColleagues } from '@/lib/workspace'

import { pageContext } from '../session'
import { KeepNotes } from './KeepNotes'

export const metadata: Metadata = { title: 'Notes' }

/** Personal notes, Google Keep style: pinned/others, archive, trash, labels, reminders, link previews. */
export default async function NotesPage() {
  const { user, workspace } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  await purgeOldTrash(payload, user)

  const [notes, labels, colleagues] = await Promise.all([
    payload.find({ collection: 'notes', depth: 1, limit: 1000, overrideAccess: false, sort: '-order', user }),
    payload.find({ collection: 'note-labels', depth: 0, overrideAccess: false, pagination: false, sort: 'name', user }),
    getColleagues(user),
  ])

  return (
    <KeepNotes
      canCreate={workspace.canCreateNote}
      initialLabels={labels.docs.map((l) => ({ id: l.id, name: l.name }))}
      initialNotes={notes.docs.map((n) => toNoteDTO(n, user))}
      me={{ avatarUrl: typeof user.avatar === 'object' && user.avatar ? (user.avatar.url ?? null) : null, id: user.id, mobile: user.mobile, name: user.name ?? null }}
      people={colleagues}
    />
  )
}
