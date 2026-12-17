'use client'

import {
  CalendarDays,
  CalendarRange,
  CircleHelp,
  Keyboard,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Network,
  NotebookPen,
  PenTool,
  Radar,
  Users,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import React, { useEffect, useState } from 'react'

import { touchPresence } from '@/app/(app)/actions'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import type { MessageKey } from '@/lib/i18n/messages'
import type { Workspace } from '@/lib/workspace'
import { HEARTBEAT_MS } from '@/lib/presenceTimes'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { Avatar } from './Avatar'
import { BrandMark } from './BrandMark'
import { InviteDialog } from './InviteDialog'
import { QuickCreate } from './QuickCreate'
import { LanguageSwitch } from './LanguageSwitch'
import { MobileTabBar } from './MobileTabBar'
import { Shortcuts, SHORTCUTS_EVENT } from './Shortcuts'
import { ThemeSwitch } from './ThemeSwitch'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

export type ShellUser = {
  avatarUrl: null | string
  id: number
  mobile: string
  name: null | string
  plan: 'free' | 'pro'
}

type NavItem = {
  badge?: number
  href: string
  icon: LucideIcon
  label: MessageKey
}

const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)

const SectionLabel: React.FC<{ action?: React.ReactNode; children: React.ReactNode }> = ({
  action,
  children,
}) => (
  <div className="flex items-center justify-between px-3 pt-6 pb-2">
    <span className="text-xs text-muted-foreground">{children}</span>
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
            full ? 'font-medium text-amber-700 dark:text-amber-300' : 'text-muted-foreground',
          )}
        >
          {t('plan.usage', { limit, used: Math.min(used, limit) })}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div
          className={cn('h-full rounded-full', full ? 'bg-amber-500' : 'bg-foreground/50')}
          style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
        />
      </div>
    </div>
  )
}

const SidebarContent: React.FC<{
  /** A link was pressed (`href`), or the menu should just close (no `href`). */
  onNavigate?: (href?: string) => void
  user: ShellUser
  workspace: Workspace
}> = ({ onNavigate, user, workspace }) => {
  const pathname = usePathname()
  const { digits, t } = useI18n()

  // The active workspace: its dashboard, projects, tasks, meetings, people and radar.
  const workspaceNav: NavItem[] = [
    {
      href: '/',
      icon: LayoutDashboard,
      label: 'nav.dashboard',
    },
    {
      badge: workspace.counts.projects,
      href: '/projects',
      icon: FolderKanban,
      label: 'nav.projects',
    },
    {
      badge: workspace.counts.openTasks,
      href: '/tasks',
      icon: ListChecks,
      label: 'nav.tasks',
    },
    {
      href: '/meetings',
      icon: CalendarDays,
      label: 'nav.meetings',
    },
    {
      badge: workspace.counts.teammates,
      href: '/team',
      icon: Users,
      label: 'nav.team',
    },
    { href: '/radar', icon: Radar, label: 'nav.radar' },
  ]
  // Personal: belongs to the user, not to any workspace (calendar across all of them; whiteboards, notes and maps shareable).
  const personalNav: NavItem[] = [
    {
      href: '/calendar',
      icon: CalendarRange,
      label: 'nav.calendar',
    },
    {
      href: '/whiteboards',
      icon: PenTool,
      label: 'nav.whiteboardMine',
    },
    {
      href: '/notes',
      icon: NotebookPen,
      label: 'nav.notes',
    },
    {
      href: '/mindmaps',
      icon: Network,
      label: 'nav.mindmaps',
    },
  ]

  const helpNav: NavItem[] = [
    { href: '/help', icon: CircleHelp, label: 'nav.help' },
  ]

  const renderNav = (items: NavItem[], label: string) => (
    <nav aria-label={label}>
      <ul className="flex flex-col gap-0.5">
        {items.map(({ badge, href, icon: Icon, label: key }) => {
          const active = isActive(pathname, href)
          return (
            <li key={href}>
              <Link
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex min-h-11 items-center gap-2.5 rounded-[10px] px-3 text-[0.925rem] transition-colors duration-150 lg:min-h-9',
                  active
                    ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                )}
                href={href}
                onClick={() => onNavigate?.(href)}
              >
                <Icon
                  aria-hidden
                  className={cn(
                    'size-[1.125rem] shrink-0',
                    active ? 'text-primary' : 'text-muted-foreground group-hover:text-sidebar-accent-foreground',
                  )}
                  strokeWidth={1.5}
                />
                <span className="flex-1 truncate">{t(key)}</span>
                {badge ? (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {digits(String(badge))}
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )

  return (
    <div className="flex h-full flex-col">
      {/* TaskBan, then the workspace drawer */}
      <div className="flex flex-col gap-3 px-4 pt-5 pb-3">
        <div className="flex items-center gap-3">
          <BrandMark />
          <p className="truncate text-lg font-semibold text-sidebar-accent-foreground">
            {t('appName')}
          </p>
        </div>
        <WorkspaceSwitcher
          active={workspace.active}
          canCreate={workspace.canCreateWorkspace}
          onNavigate={onNavigate}
          workspaces={workspace.workspaces}
        />
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-4 [scrollbar-width:thin]">
        {/* Segment 1: the active workspace */}
        <section aria-labelledby="sidebar-workspace" className="rounded-2xl">
          <SectionLabel>
            <span id="sidebar-workspace">{t('nav.segment.workspace')}</span>
          </SectionLabel>
          {renderNav(workspaceNav, t('nav.segment.workspace'))}
        </section>

        {/* Segment 2: personal, outside any workspace */}
        <section
          aria-labelledby="sidebar-personal"
          className="mt-4 border-t border-sidebar-border"
        >
          <SectionLabel>
            <span id="sidebar-personal">{t('nav.segment.personal')}</span>
          </SectionLabel>
          {renderNav(personalNav, t('nav.segment.personal'))}
        </section>

        <section className="mt-4 flex items-center gap-1 border-t border-sidebar-border pt-3">
          <div className="min-w-0 flex-1">{renderNav(helpNav, t('nav.help'))}</div>
          <button
            aria-label={t('shortcuts.title')}
            className="hidden size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground lg:grid"
            onClick={() => window.dispatchEvent(new Event(SHORTCUTS_EVENT))}
            title={`${t('shortcuts.title')} ( ? )`}
            type="button"
          >
            <Keyboard aria-hidden className="size-[1.125rem]" strokeWidth={1.5} />
          </button>
        </section>
      </div>

      {/* Free plan usage */}
      {workspace.plan && (
        <div className="border-t border-sidebar-border px-6 py-4">
          <p className="mb-2 text-xs font-medium text-sidebar-accent-foreground">
            {t('plan.free')}
          </p>
          {/* The project limit applies to the free workspace you own. */}
          {workspace.active.role === 'owner' && (
            <PlanMeter
              label={t('nav.projects')}
              limit={workspace.plan.limits.projects}
              used={workspace.plan.usage.projects}
            />
          )}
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
        <div className="flex items-center gap-3 px-1">
          <Link
            aria-current={pathname === '/me' ? 'page' : undefined}
            aria-label={t('me.open')}
            className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 transition-colors hover:bg-sidebar-accent/60"
            href="/me"
            onClick={() => onNavigate?.('/me')}
            title={t('me.open')}
          >
            <Avatar id={user.id} name={user.name} online src={user.avatarUrl} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-sidebar-accent-foreground">
                {user.name || digits(user.mobile.replace(/^\+98/, '0'))}
              </p>
              <p
                className="truncate text-xs text-muted-foreground"
              >
                {t(`plan.${user.plan}`)}
              </p>
            </div>
          </Link>
          <Link
            aria-label={t('user.logout')}
            className="grid size-9 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            href="/logout"
            prefetch={false}
            title={t('user.logout')}
          >
            <LogOut strokeWidth={1.5} aria-hidden className="size-[1.125rem] rtl:-scale-x-100" />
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

  // Back and Forward show a page as it was when it was left (the router keeps that copy, and so
  // does the browser's back-forward cache), so a list would miss what was made since: a new
  // whiteboard or meeting. Fetch the page fresh once it is shown again.
  const router = useRouter()
  useEffect(() => {
    const refresh = () => window.setTimeout(() => router.refresh(), 0)
    const onShow = (e: PageTransitionEvent) => e.persisted && refresh()
    window.addEventListener('popstate', refresh)
    window.addEventListener('pageshow', onShow)
    return () => {
      window.removeEventListener('popstate', refresh)
      window.removeEventListener('pageshow', onShow)
    }
  }, [router])

  // "Online" for teammates: a heartbeat while this tab is visible.
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === 'visible') void touchPresence()
    }
    beat()
    const timer = window.setInterval(beat, HEARTBEAT_MS)
    document.addEventListener('visibilitychange', beat)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
    }
  }, [])

  const openInvite = () => {
    setDrawer(false)
    setInvite(true)
  }

  return (
    <div className="min-h-dvh bg-background">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-72 border-e border-sidebar-border bg-sidebar lg:block">
        <SidebarContent user={user} workspace={workspace} />
      </aside>

      <Sheet onOpenChange={setDrawer} open={drawer}>
        <SheetContent
          className="w-[86%] max-w-xs gap-0 border-sidebar-border bg-sidebar p-0"
          dir={dir}
          side={dir === 'rtl' ? 'right' : 'left'}
        >
          <SheetTitle className="sr-only">{t('nav.main')}</SheetTitle>
          <SidebarContent
            // A link keeps the menu open until the new page is there (the effect above closes it):
            // closing at once lets the menu's history clean-up race the navigation and cancel it.
            onNavigate={(href) => {
              if (!href || href === pathname) setDrawer(false)
            }}
            user={user}
            workspace={workspace}
          />
        </SheetContent>
      </Sheet>

      <main className="lg:ps-72">
        {/* Every page (dashboard, tasks, projects, a project's tabs…) uses the full width with the
            same gutters, so content starts just beside the sidebar. */}
        {/* pb-24 keeps the last row clear of the fixed QuickCreate FAB on desktop, and of the
            mobile tab bar (its own height plus the raised centre button) on phones. */}
        <div className="w-full px-4 pt-6 pb-32 sm:px-6">{children}</div>
      </main>

      <MobileTabBar onMore={() => setDrawer(true)} />
      <QuickCreate />
      <Shortcuts onInvite={workspace.adminProjects.length > 0 ? openInvite : undefined} />

      <InviteDialog
        key={workspace.adminProjects.map((p) => p.id).join(',')}
        onOpenChange={setInvite}
        open={invite}
        projects={workspace.adminProjects}
      />
    </div>
  )
}
