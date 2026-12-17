'use client'

import { ArrowDownWideNarrow, File, SquareKanban } from 'lucide-react'
import React, { useState } from 'react'

import { FileBadge } from '@/components/board/fileKind'
import { MultiFilter } from '@/components/board/MultiFilter'
import { FilterBar, filterPill, filterPillOn } from '@/components/ui/filter-bar'
import { NativeSelect } from '@/components/ui/native-select'
import { localizeDigits, toAsciiDigits } from '@/lib/i18n/digits'
import type { MessageKey } from '@/lib/i18n/messages'
import { normalize } from '@/lib/search'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { FileActions } from './FileActions'

export type ProjectFile = {
  alt: string
  createdAt: string
  filename: string
  id: number
  manage: boolean
  /** Upload date and size, already written in the viewer's language. */
  meta: string
  mimeType: null | string
  name: string
  preview: null | string
  size: number
  task: string
  taskId: number
  url: string
}

const TYPES = ['image', 'document', 'media', 'other'] as const
type FileType = (typeof TYPES)[number]

const TYPE_LABEL: Record<FileType, MessageKey> = {
  document: 'project.files.type.document',
  image: 'project.files.type.image',
  media: 'project.files.type.media',
  other: 'project.files.type.other',
}

const typeOf = ({ filename, mimeType }: ProjectFile): FileType => {
  const mime = mimeType ?? ''
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('audio/') || mime.startsWith('video/')) return 'media'
  if (
    mime.startsWith('text/') ||
    /\.(pdf|docx?|odt|rtf|xlsx?|ods|csv|pptx?|odp|txt|md)$/i.test(filename)
  )
    return 'document'
  return 'other'
}

const SORTS = ['new', 'old', 'name', 'size'] as const
type Sort = (typeof SORTS)[number]

const SORT_LABEL: Record<Sort, MessageKey> = {
  name: 'project.files.sort.name',
  new: 'project.files.sort.new',
  old: 'project.files.sort.old',
  size: 'project.files.sort.size',
}

/** The project's files as cards, with a search, filters for type and card, and a sort order. */
export const FilesView: React.FC<{ files: ProjectFile[]; projectId: number }> = ({
  files,
  projectId,
}) => {
  const { locale, t } = useI18n()
  const [query, setQuery] = useState('')
  const [types, setTypes] = useState<string[]>([])
  const [cards, setCards] = useState<string[]>([])
  const [sort, setSort] = useState<Sort>('new')

  const present = new Set(files.map(typeOf))
  const tasks = new Map(files.map((f) => [String(f.taskId), f.task]))
  const q = normalize(query)

  // `files` arrives newest first.
  const shown = files.filter(
    (f) =>
      (!q || normalize(`${f.name} ${f.task}`).includes(q)) &&
      (!types.length || types.includes(typeOf(f))) &&
      (!cards.length || cards.includes(String(f.taskId))),
  )
  if (sort === 'old') shown.reverse()
  if (sort === 'name') shown.sort((a, b) => a.name.localeCompare(b.name, locale))
  if (sort === 'size') shown.sort((a, b) => b.size - a.size)

  return (
    <section
      aria-label={t('project.files.title')}
      className="tb-rise flex flex-col gap-3 max-sm:gap-2 max-sm:pt-2"
    >
      <FilterBar
        active={Boolean(query || types.length || cards.length)}
        onClear={() => {
          setQuery('')
          setTypes([])
          setCards([])
        }}
        onSearch={(v) => setQuery(toAsciiDigits(v))}
        search={t('project.files.search')}
        value={localizeDigits(query, locale)}
      >
        <MultiFilter
          allIcon={<File aria-hidden className="size-4 text-muted-foreground" />}
          allLabel={t('project.files.type.all')}
          className={filterPill}
          label={t('project.files.type')}
          onChange={setTypes}
          options={TYPES.filter((type) => present.has(type)).map((type) => ({
            label: t(TYPE_LABEL[type]),
            value: type,
          }))}
          value={types}
        />
        <MultiFilter
          allIcon={<SquareKanban aria-hidden className="size-4 text-muted-foreground" />}
          allLabel={t('project.files.card.all')}
          className={filterPill}
          label={t('project.files.card')}
          onChange={setCards}
          options={[...tasks].map(([value, label]) => ({ label, value }))}
          value={cards}
        />
        <NativeSelect
          aria-label={t('project.files.sort')}
          className={cn(filterPill, 'pe-9', sort !== 'new' && filterPillOn)}
          onChange={(e) => setSort(e.target.value as Sort)}
          value={sort}
        >
          {SORTS.map((s) => (
            <option key={s} value={s}>
              <span className="flex items-center gap-2">
                <ArrowDownWideNarrow aria-hidden className="size-4 shrink-0" />
                {t(SORT_LABEL[s])}
              </span>
            </option>
          ))}
        </NativeSelect>
      </FilterBar>

      {shown.length === 0 ? (
        <p className="rounded-3xl border border-dashed px-6 py-16 text-center text-sm text-muted-foreground">
          {t('project.files.noMatch')}
        </p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-3 rounded-2xl border bg-card p-3 transition-colors hover:border-primary/30"
            >
              <a
                className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted/50"
                href={f.url}
                rel="noreferrer"
                target="_blank"
                title={f.name}
              >
                {f.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    alt={f.alt}
                    className="absolute inset-0 size-full object-cover"
                    loading="lazy"
                    src={f.preview}
                  />
                ) : (
                  <FileBadge className="size-6" file={f.filename} mimeType={f.mimeType} />
                )}
              </a>
              <div className="min-w-0 flex-1">
                <p
                  className="line-clamp-2 text-sm leading-6 font-medium [overflow-wrap:anywhere]"
                  title={f.name}
                >
                  {/* Isolated, so an English name still lines up with the panel. */}
                  <bdi>{f.name}</bdi>
                </p>
                <p
                  className="line-clamp-1 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]"
                  title={f.task}
                >
                  <bdi>{t('project.files.task', { title: f.task })}</bdi>
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  <time dateTime={f.createdAt}>{f.meta}</time>
                </p>
              </div>
              <FileActions
                fileId={f.id}
                filename={f.filename}
                manage={f.manage}
                name={f.name}
                projectId={projectId}
                taskId={f.taskId}
                url={f.url}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
