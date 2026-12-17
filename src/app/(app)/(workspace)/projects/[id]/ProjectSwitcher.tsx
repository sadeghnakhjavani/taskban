'use client'

import { Check, ChevronsUpDown, FolderKanban, Pin, Search } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import React, { useState } from 'react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { percentOf } from '@/components/shell/ProgressBar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import { formatNumber } from '@/lib/i18n/messages'
import type { WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

/**
 * The project's mark, name and description as one button: it opens the list of the user's
 * projects to jump to another one, staying on the same tab (board, tasks, calendar, files).
 */
export const ProjectSwitcher: React.FC<{
  current: {
    avatarUrl: null | string
    color: null | string
    description: null | string
    id: number
    name: string
  }
  projects: WorkspaceProject[]
  /** Only the project's mark, for the tab row of a phone. */
  compact?: boolean
}> = ({ compact, current, projects }) => {
  const { dir, locale, t } = useI18n()
  const pathname = usePathname()
  const router = useRouter()
  const [query, setQuery] = useState('')

  // "/projects/4/tasks" → "/tasks"; the board itself has no suffix.
  const tab = pathname.replace(/^\/projects\/\d+/, '')
  const q = query.trim().toLocaleLowerCase()
  const sorted = [...projects]
    .filter((p) => !q || p.name.toLocaleLowerCase().includes(q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name, locale))
  const percent = (p: WorkspaceProject) =>
    `${formatNumber(percentOf(p.progressDone, p.progressTotal), locale)}${locale === 'fa' ? '٪' : '%'}`

  return (
    <DropdownMenu dir={dir} onOpenChange={(open) => !open && setQuery('')}>
      <DropdownMenuTrigger
        aria-label={t('project.switch')}
        className={
          compact
            ? 'grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl focus-visible:bg-muted focus-visible:outline-none data-[state=open]:bg-muted'
            : 'group -mx-2 flex max-w-full min-w-0 max-sm:max-w-[calc(100%-2.75rem)] cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 max-sm:gap-2 max-sm:py-1 text-start transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none data-[state=open]:bg-muted/70'
        }
        title={t('project.switch')}
      >
        <ProjectAvatar
          className={
            compact
              ? 'size-7 rounded-lg text-xs'
              : 'size-10 rounded-2xl text-base max-sm:size-8 max-sm:rounded-xl max-sm:text-sm'
          }
          color={current.color}
          name={current.name}
          src={current.avatarUrl}
        />
        {!compact && (
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="text-lg font-semibold [overflow-wrap:anywhere] max-sm:truncate sm:text-2xl">
                <bdi>{current.name}</bdi>
              </span>
              <ChevronsUpDown
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
              />
            </span>
            {current.description && (
              <span className="line-clamp-2 text-sm max-sm:hidden text-muted-foreground">
                <bdi>{current.description}</bdi>
              </span>
            )}
          </span>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-80 rounded-2xl p-1.5">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          {t('project.switch')}
        </DropdownMenuLabel>
        {projects.length > 6 && (
          <div className="relative px-1 pb-1.5" onKeyDown={(e) => e.stopPropagation()}>
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-[60%] text-muted-foreground"
            />
            <input
              aria-label={t('project.switch.search')}
              autoFocus
              className="h-9 w-full rounded-xl bg-muted ps-8 pe-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('project.switch.search')}
              value={query}
            />
          </div>
        )}
        <div className="max-h-80 overflow-y-auto">
          {sorted.map((p) => {
            const here = p.id === current.id
            return (
              <DropdownMenuItem
                key={p.id}
                className={cn('gap-2.5 rounded-xl py-2', here && 'bg-primary/5')}
                onSelect={() => !here && router.push(`/projects/${p.id}${tab}`)}
              >
                <ProjectAvatar
                  className="size-8 rounded-xl"
                  color={p.color}
                  name={p.name}
                  src={p.avatarUrl}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn('truncate font-semibold', here && 'text-primary')} dir="auto">
                    {p.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t('projects.members', { n: p.members })} · {percent(p)}
                  </span>
                </span>
                {p.pinned && (
                  <Pin aria-label={t('card.pinned')} className="size-3.5 text-muted-foreground" />
                )}
                {here && <Check aria-hidden className="text-primary" />}
              </DropdownMenuItem>
            )
          })}
          {!sorted.length && (
            <p className="px-2 py-4 text-center text-sm text-muted-foreground">
              {t('project.switch.none')}
            </p>
          )}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="rounded-xl">
          <Link href="/projects">
            <FolderKanban aria-hidden />
            {t('project.switch.all')}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
