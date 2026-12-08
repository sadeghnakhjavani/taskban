'use client'

import {
  Activity,
  ChevronLeft,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  NotebookPen,
  Plus,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React, { useEffect, useState } from 'react'

import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import type { MessageKey } from '@/lib/i18n/messages'
import type { Workspace } from '@/lib/workspace'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { Avatar } from './Avatar'
import { BrandMark } from './BrandMark'
import { InviteDialog } from './InviteDialog'
import { LanguageSwitch } from './LanguageSwitch'
import { ThemeSwitch } from './ThemeSwitch'

export type ShellUser = {
  avatarUrl: null | string
  id: number
  mobile: string
  name: null | string
  orgRole: 'admin' | 'guest' | 'member' | 'owner'
}

type NavItem = {
  badge?: number
  href: string
  icon: LucideIcon
  label: MessageKey
  /** Icon tile colours: each section keeps its own hue so it is found at a glance. */
  tone: string
}

const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)

const SectionLabel: React.FC<{ action?: React.ReactNode; children: React.ReactNode }> = ({
  action,
  children,
}) => (
  <div className="flex items-center justify-between px-3 pt-5 pb-2">
    <span className="text-xs font-semibold text-muted-foreground">{children}</span>
    {action}
  </div>
)

const PlanMeter: React.FC<{ label: string; limit: number; used: number }> = ({
  label,
  limit,
  used,
}) => {
  const { t } = useI18n()
  const full = used >= limit
  return (
    <div className="mb-2 last:mb-0">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-sidebar-foreground">{label}</span>
        <span
          className={cn(
            'tabular-nums',
            full ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-muted-foreground',
          )}
        >
          {t('plan.usage', { limit, used: Math.min(used, limit) })}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-amber-500/15">
        <div
          className="h-full rounded-full bg-amber-500 transition-[width] duration-500"
          style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
        />
      </div>
    </div>
  )
}

const SidebarContent: React.FC<{
  onNavigate?: () => void
  onInvite: () => void
  user: ShellUser
  workspace: Workspace
}> = ({ onInvite, onNavigate, user, workspace }) => {
  const pathname = usePathname()
  const { digits, t } = useI18n()

  const nav: NavItem[] = [
    {
      href: '/',
      icon: LayoutDashboard,
      label: 'nav.dashboard',
      tone: 'text-indigo-500 bg-indigo-500/10',
    },
    {
      badge: workspace.counts.projects,
      href: '/projects',
      icon: FolderKanban,
      label: 'nav.projects',
      tone: 'text-sky-500 bg-sky-500/10',
    },
    {
      badge: workspace.counts.openTasks,
      href: '/tasks',
      icon: ListChecks,
      label: 'nav.tasks',
      tone: 'text-emerald-500 bg-emerald-500/10',
    },
    {
      href: '/notes',
      icon: NotebookPen,
      label: 'nav.notes',
      tone: 'text-amber-500 bg-amber-500/10',
    },
    {
      href: '/monitoring',
      icon: Activity,
      label: 'nav.monitoring',
      tone: 'text-rose-500 bg-rose-500/10',
    },
  ]

  const teammates = workspace.teammates.slice(0, 6)
  const more = workspace.teammates.length - teammates.length
  const canInvite = workspace.adminProjects.length > 0

  return (
    <div className="flex h-full flex-col">
      {/* Organization */}
      <div className="flex items-center gap-3 px-4 pt-5 pb-4">
        <BrandMark />
        <div className="min-w-0">
          <p className="truncate font-extrabold tracking-tight text-sidebar-accent-foreground">
            {t('appName')}
          </p>
          <p className="truncate text-xs text-muted-foreground">{workspace.orgName}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4 [scrollbar-width:thin]">
        <nav aria-label={t('nav.main')}>
          <ul className="flex flex-col gap-0.5">
            {nav.map(({ badge, href, icon: Icon, label, tone }) => {
              const active = isActive(pathname, href)
              return (
                <li key={href}>
                  <Link
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group relative flex min-h-11 items-center gap-3 rounded-xl px-2.5 text-[0.925rem] font-medium transition-colors duration-200',
                      active
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_0_0_0_1px_var(--sidebar-border)]'
                        : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                    )}
                    href={href}
                    onClick={onNavigate}
                  >
                    {active && (
                      <span
                        aria-hidden
                        className="absolute inset-y-2.5 -start-3 w-1 rounded-e-full bg-gradient-to-b from-indigo-400 to-violet-500"
                      />
                    )}
                    <span
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-lg transition-transform duration-200 group-hover:scale-105',
                        active
                          ? 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/30'
                          : tone,
                      )}
                    >
                      <Icon aria-hidden className="size-[1.1rem]" strokeWidth={2.1} />
                    </span>
                    <span className="flex-1 truncate">{t(label)}</span>
                    {badge ? (
                      <span
                        className={cn(
                          'min-w-6 rounded-full px-1.5 py-0.5 text-center text-[0.7rem] font-bold tabular-nums',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {digits(String(badge))}
                      </span>
                    ) : null}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Teammates */}
        <section aria-labelledby="sidebar-team">
          <SectionLabel
            action={
              <Link
                className="flex min-h-7 items-center gap-0.5 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                href="/team"
                onClick={onNavigate}
              >
                {t('team.all')}
                <ChevronLeft aria-hidden className="size-3.5 ltr:rotate-180" />
              </Link>
            }
          >
            <span id="sidebar-team">{t('nav.team')}</span>
          </SectionLabel>

          <ul className="flex flex-col gap-0.5">
            {teammates.map((person) => (
              <li key={person.id}>
                <Link
                  className={cn(
                    'flex min-h-12 items-center gap-3 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-sidebar-accent/60',
                    isActive(pathname, '/team') && 'text-sidebar-accent-foreground',
                  )}
                  href="/team"
                  onClick={onNavigate}
                >
                  <Avatar
                    className="size-8"
                    id={person.id}
                    name={person.name}
                    online={person.you}
                    src={person.avatarUrl}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-sidebar-accent-foreground">
                        {person.name || t('team.noName')}
                      </span>
                      {person.you && (
                        <span className="rounded-md bg-primary/10 px-1.5 text-[0.65rem] font-semibold text-primary">
                          {t('team.you')}
                        </span>
                      )}
                    </span>
                    <bdi
                      className="block truncate text-xs text-muted-foreground tabular-nums"
                      dir="ltr"
                    >
                      {digits(person.mobile.replace(/^\+98/, '0'))}
                    </bdi>
                  </span>
                </Link>
              </li>
            ))}
            {more > 0 && (
              <li>
                <Link
                  className="flex min-h-9 items-center rounded-xl px-2.5 text-xs text-muted-foreground hover:bg-sidebar-accent/60"
                  href="/team"
                  onClick={onNavigate}
                >
                  +{digits(String(more))}
                </Link>
              </li>
            )}
          </ul>

          {canInvite && (
            <button
              className="mt-2 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-sidebar-border px-2.5 text-sm font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
              onClick={onInvite}
              type="button"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-primary/10">
                <Plus aria-hidden className="size-4" />
              </span>
              {t('team.invite')}
            </button>
          )}
        </section>
      </div>

      {/* Free plan usage */}
      {workspace.plan && (
        <div className="mx-3 mb-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-3">
          <p className="mb-2.5 text-xs font-bold text-amber-700 dark:text-amber-300">
            {t('plan.free')}
          </p>
          <PlanMeter
            label={t('nav.projects')}
            limit={workspace.plan.limits.projects}
            used={workspace.plan.usage.projects}
          />
          <PlanMeter
            label={t('nav.notes')}
            limit={workspace.plan.limits.notes}
            used={workspace.plan.usage.notes}
          />
        </div>
      )}

      {/* Account */}
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center justify-between gap-2 pb-3">
          <LanguageSwitch compact />
          <ThemeSwitch />
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-sidebar-accent/70 p-2.5">
          <Avatar id={user.id} name={user.name} online src={user.avatarUrl} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-sidebar-accent-foreground">
              {user.name || digits(user.mobile.replace(/^\+98/, '0'))}
            </p>
            <p
              className={cn(
                'truncate text-xs',
                user.orgRole === 'guest'
                  ? 'font-medium text-amber-600 dark:text-amber-400'
                  : 'text-muted-foreground',
              )}
            >
              {t(`role.${user.orgRole}`)}
            </p>
          </div>
          <Link
            aria-label={t('user.logout')}
            className="grid size-9 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            href="/logout"
            prefetch={false}
            title={t('user.logout')}
          >
            <LogOut aria-hidden className="size-4 rtl:-scale-x-100" />
          </Link>
        </div>
      </div>
    </div>
  )
}

/**
 * The signed-in frame: a fixed sidebar on large screens, a top bar with a drawer below that.
 * Everything uses logical sides (start/end), so it mirrors for English.
 */
export const AppShell: React.FC<{
  children: React.ReactNode
  user: ShellUser
  workspace: Workspace
}> = ({ children, user, workspace }) => {
  const { dir, t } = useI18n()
  const pathname = usePathname()
  const [drawer, setDrawer] = useState(false)
  const [invite, setInvite] = useState(false)

  useEffect(() => setDrawer(false), [pathname])

  const openInvite = () => {
    setDrawer(false)
    setInvite(true)
  }

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-72 border-e border-sidebar-border bg-sidebar lg:block">
        <SidebarContent onInvite={openInvite} user={user} workspace={workspace} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-lg lg:hidden">
        <button
          aria-expanded={drawer}
          aria-label={t('nav.open')}
          className="-ms-2 grid size-11 cursor-pointer place-items-center rounded-xl hover:bg-muted"
          onClick={() => setDrawer(true)}
          type="button"
        >
          <Menu aria-hidden className="size-5" />
        </button>
        <BrandMark className="size-8" />
        <span className="font-extrabold tracking-tight">{t('appName')}</span>
      </header>

      <Sheet onOpenChange={setDrawer} open={drawer}>
        <SheetContent
          className="w-[86%] max-w-xs gap-0 border-sidebar-border bg-sidebar p-0"
          dir={dir}
          side={dir === 'rtl' ? 'right' : 'left'}
        >
          <SheetTitle className="sr-only">{t('nav.main')}</SheetTitle>
          <SidebarContent
            onInvite={openInvite}
            onNavigate={() => setDrawer(false)}
            user={user}
            workspace={workspace}
          />
        </SheetContent>
      </Sheet>

      <main className="lg:ps-72">
        {/* The project list and a project's pages (board, tasks, files…) use the full width with the
            same gutters, so content starts just beside the sidebar. */}
        <div
          className={cn(
            'mx-auto w-full px-4 py-6 sm:px-6',
            /^\/projects(\/|$)/.test(pathname) ? 'lg:py-6' : 'max-w-6xl lg:px-10 lg:py-10',
          )}
        >
          {children}
        </div>
      </main>

      <InviteDialog
        key={workspace.adminProjects.map((p) => p.id).join(',')}
        onOpenChange={setInvite}
        open={invite}
        projects={workspace.adminProjects}
      />
    </div>
  )
}
