import { Download, Files, SquareKanban } from 'lucide-react'
import Link from 'next/link'
import type { Metadata } from 'next'
import React from 'react'

import { FileBadge } from '@/components/board/fileKind'
import { relId, sameId } from '@/access/taskban/roles'
import { formatNumber } from '@/lib/i18n/messages'
import type { Media } from '@/payload-types'

import { loadProject } from '../project'
import { FileActions } from './FileActions'

export const metadata: Metadata = { title: 'Project files' }

const sizeOf = (bytes: number, locale: 'en' | 'fa') => {
  const units = locale === 'fa' ? ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'] : ['B', 'KB', 'MB', 'GB']
  let n = bytes
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${formatNumber(n < 10 && i ? n.toFixed(1) : Math.round(n), locale)} ${units[i]}`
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
    select: { assignees: true, attachmentNames: true, attachments: true, createdBy: true, title: true },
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

  if (!files.length)
    return (
      <section className="tb-rise flex flex-col items-center gap-3 rounded-3xl border border-dashed px-6 py-16 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Files aria-hidden className="size-6" />
        </span>
        <h2 className="text-lg font-bold">{t('project.files.title')}</h2>
        <p className="max-w-md text-sm leading-6 text-muted-foreground">{t('project.files.empty')}</p>
      </section>
    )

  return (
    <section aria-label={t('project.files.title')} className="tb-rise flex flex-col gap-3">
      <h2 className="text-sm text-muted-foreground">
        {t('project.files.title')} · {formatNumber(files.length, locale)}
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
        {files.map(({ file, manage, name: given, task, taskId }) => {
          const mime = file.mimeType ?? ''
          const name = given || (file.filename ?? file.alt)
          const preview = mime.startsWith('image/') ? (file.thumbnailURL ?? file.url) : null
          const action =
            'flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary'
          return (
            <li key={file.id} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
              <a
                className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-muted/50"
                href={file.url!}
                rel="noreferrer"
                target="_blank"
                title={name}
              >
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt={file.alt || name} className="absolute inset-0 size-full object-cover" loading="lazy" src={preview} />
                ) : (
                  <FileBadge file={file.filename ?? ''} mimeType={file.mimeType ?? null} />
                )}
              </a>
              <div className="flex flex-1 flex-col gap-1 p-3">
                <p className="text-sm leading-6 font-semibold break-words [overflow-wrap:anywhere]" dir="auto" title={name}>
                  {name}
                </p>
                <p className="text-xs leading-5 break-words text-muted-foreground [overflow-wrap:anywhere]" dir="auto">
                  {t('project.files.task', { title: task })}
                </p>
                <p className="text-xs text-muted-foreground">
                  <time dateTime={file.createdAt}>{t('project.files.uploaded', { date: date.format(new Date(file.createdAt)) })}</time>
                  {file.filesize ? <> · {sizeOf(file.filesize, locale)}</> : null}
                </p>
                {/* Pinned to the bottom so the buttons line up across a row. */}
                <div className="mt-auto flex gap-2 pt-2">
                  <a className={action} download={file.filename ?? name} href={file.url!}>
                    <Download aria-hidden className="size-4" />
                    {t('project.files.download')}
                  </a>
                  <Link className={action} href={`/projects/${id}?card=${taskId}`}>
                    <SquareKanban aria-hidden className="size-4" />
                    {t('project.files.openCard')}
                  </Link>
                </div>
                {manage && <FileActions className={action} fileId={file.id} name={name} taskId={taskId} />}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
