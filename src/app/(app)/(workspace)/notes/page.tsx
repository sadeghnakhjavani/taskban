import configPromise from '@payload-config'
import { NotebookPen, Pin, Users } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import React from 'react'

import { CreateNote } from '@/components/shell/CreateDialogs'
import { EmptyState, PageHeader } from '@/components/shell/Page'
import { ShareButton } from '@/components/shell/ShareDialog'
import { relId } from '@/access/taskban/roles'
import { getColleagues } from '@/lib/workspace'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Notes' }

export default async function NotesPage() {
  const { t, user, workspace } = await pageContext()
  const header = (
    <PageHeader
      actions={<CreateNote allowed={workspace.canCreateNote} />}
      subtitle={t('notes.subtitle')}
      title={t('nav.notes')}
    />
  )

  const payload = await getPayload({ config: configPromise })
  const colleagues = await getColleagues(user)
  const { docs } = await payload.find({
    collection: 'notes',
    depth: 0,
    limit: 100,
    overrideAccess: false,
    sort: ['-pinned', '-updatedAt'],
    user,
    where: { archived: { not_equals: true } },
  })

  return (
    <>
      {header}
      {docs.length ? (
        <div className="tb-rise columns-1 gap-3 sm:columns-2 xl:columns-3">
          {docs.map((note) => (
            <article
              key={note.id}
              className="mb-3 break-inside-avoid rounded-3xl border bg-card p-5"
              style={note.color ? { borderTop: `4px solid ${note.color}` } : undefined}
            >
              <div className="flex items-start gap-2">
                {note.title && <h2 className="flex-1 font-bold">{note.title}</h2>}
                {note.pinned && <Pin aria-hidden className="size-4 shrink-0 text-primary" />}
              </div>
              {note.content && (
                <p className="mt-2 line-clamp-6 text-sm leading-7 whitespace-pre-line text-muted-foreground">{note.content}</p>
              )}
              <footer className="mt-3 flex items-center justify-end">
                {String(relId(note.owner)) === String(user.id) ? (
                  <ShareButton
                    collection="notes"
                    colleagues={colleagues}
                    id={note.id}
                    shares={(note.shares ?? []).map((s) => ({
                      permission: s.permission === 'edit' ? 'edit' : 'view',
                      user: Number(relId(s.user)),
                    }))}
                    title={note.title || t('nav.notes')}
                  />
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Users aria-hidden className="size-3.5" />
                    {t('share.sharedWithMe')}
                  </span>
                )}
              </footer>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState icon={NotebookPen} text={t('notes.empty')} />
      )}
    </>
  )
}
