import { Files } from 'lucide-react'
import type { Metadata } from 'next'
import React from 'react'

import { relId, sameId } from '@/access/taskban/roles'
import { localizeDigits } from '@/lib/i18n/digits'
import type { Media } from '@/payload-types'

import { loadProject } from '../project'
import { FilesView } from './FilesView'

export const metadata: Metadata = { title: 'Project files' }

const sizeOf = (bytes: number, locale: 'en' | 'fa') => {
  const units =
    locale === 'fa' ? ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'] : ['B', 'KB', 'MB', 'GB']
  let n = bytes
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${localizeDigits(String(n < 10 && i ? n.toFixed(1) : Math.round(n)), locale)} ${units[i]}`
}

/**
 * Every file attached to the project's cards, newest first, to look at and download. The card's
 * creator, its assignees and project admins may also rename or delete a file.
 */
export default async function ProjectFilesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id, locale, payload, role, t, user } = await loadProject((await params).id)

  const tasks = await payload.find({
    collection: 'tasks',
    depth: 1,
    overrideAccess: false,
    pagination: false,
    select: {
      assignees: true,
      attachmentNames: true,
      attachments: true,
      createdBy: true,
      title: true,
    },
    user,
    where: { project: { equals: id } },
  })

  const seen = new Set<number>()
  const files: { file: Media; manage: boolean; name?: string; task: string; taskId: number }[] = []
  for (const task of tasks.docs) {
    const names = (task.attachmentNames ?? {}) as Record<string, string>
    const manage =
      role === 'admin' ||
      sameId(task.createdBy, user.id) ||
      (task.assignees ?? []).some((a) => String(relId(a)) === String(user.id))
    for (const file of task.attachments ?? []) {
      if (typeof file !== 'object' || !file?.url || seen.has(file.id)) continue
      seen.add(file.id)
      files.push({ file, manage, name: names[String(file.id)], task: task.title, taskId: task.id })
    }
  }
  files.sort((a, b) => Date.parse(b.file.createdAt) - Date.parse(a.file.createdAt))

  const date = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', { dateStyle: 'medium' })

  // A middle dot beside Persian digits reads as a zero.
  const sep = locale === 'fa' ? '، ' : ' · '

  if (!files.length)
    return (
      <section className="tb-rise flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-16 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Files aria-hidden className="size-6" />
        </span>
        <h2 className="text-lg font-semibold">{t('project.files.title')}</h2>
        <p className="max-w-md text-sm leading-6 text-muted-foreground">
          {t('project.files.empty')}
        </p>
      </section>
    )

  return (
    <FilesView
      files={files.map(({ file, manage, name: given, task, taskId }) => {
        const name = given || (file.filename ?? file.alt)
        const uploaded = t('project.files.uploaded', {
          date: date.format(new Date(file.createdAt)),
        })
        return {
          alt: file.alt || name,
          createdAt: file.createdAt,
          filename: file.filename ?? name,
          id: file.id,
          manage,
          meta: file.filesize ? `${uploaded}${sep}${sizeOf(file.filesize, locale)}` : uploaded,
          mimeType: file.mimeType ?? null,
          name,
          preview: file.mimeType?.startsWith('image/') ? (file.thumbnailURL ?? file.url!) : null,
          size: file.filesize ?? 0,
          task,
          taskId,
          url: file.url!,
        }
      })}
      projectId={id}
    />
  )
}
