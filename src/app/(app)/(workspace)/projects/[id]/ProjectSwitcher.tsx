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
import { formatNumber } from '@/lib/i18n/messages'
import type { WorkspaceProject } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const colorOf = (color: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'

const Mark: React.FC<{ className?: string; color: null | string; name: string }> = ({
  className,
  color,
  name,
}) => {
  const c = colorOf(color)
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center font-black text-white shadow-sm', className)}
      style={{ background: `linear-gradient(135deg, color-mix(in oklch, ${c} 80%, white), ${c})` }}
    >
      {name.trim().slice(0, 1)}
    </span>
  )
}

/**
 * The project's mark, name and description as one button: it opens the list of the user's
 * projects to jump to another one, staying on the same tab (board, tasks, calendar, files).
 */
export const ProjectSwitcher: React.FC<{
  current: { color: null | string; description: null | string; id: number; name: string }
  projects: WorkspaceProject[]
}> = ({ current, projects }) => {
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
        className="group -mx-2 flex max-w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 text-start transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none data-[state=open]:bg-muted/70"
        title={t('project.switch')}
      >
        <Mark className="size-10 rounded-2xl text-base" color={current.color} name={current.name} />
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5">
            <span className="text-xl font-extrabold tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
              {current.name}
            </span>
            <ChevronsUpDown
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
            />
          </span>
          {current.description && (
            <span className="line-clamp-2 text-sm text-muted-foreground">
              {current.description}
            </span>
          )}
        </span>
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
                <Mark className="size-8 rounded-xl text-xs" color={p.color} name={p.name} />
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
