'use client'

import { CalendarRange, FolderKanban, LayoutDashboard, Menu, Plus, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React, { useEffect, useState } from 'react'

import type { MessageKey } from '@/lib/i18n/messages'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { QUICK_CREATE_EVENT } from './QuickCreate'

const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)

/** Grid columns, from the start (the right, in Farsi). Column 2 is the raised quick-create button. */
const LINKS: { col: number; href: string; icon: LucideIcon; label: MessageKey }[] = [
  { col: 0, href: '/', icon: LayoutDashboard, label: 'nav.dashboard' },
  { col: 1, href: '/projects', icon: FolderKanban, label: 'nav.projects' },
  { col: 3, href: '/calendar', icon: CalendarRange, label: 'nav.calendar' },
]

const TAB =
  'relative z-10 flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl text-[0.68rem] font-medium leading-none text-muted-foreground outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring active:[&>span:first-child]:scale-90'
const ICON = 'grid place-items-center transition-transform duration-300 ease-[cubic-bezier(0.3,1.4,0.5,1)] motion-reduce:transition-none'

/**
 * Replaces the mobile top bar: a floating bottom dock for the phone's most-used destinations —
 * dashboard, projects, a raised quick-create button, calendar and "more" (the drawer the sidebar used
 * to open from the top). One soft pill glides behind the active tab with a slight spring; it is
 * positioned with a mirrored custom property so it travels the right way in Farsi.
 */
export const MobileTabBar: React.FC<{ onMore: () => void }> = ({ onMore }) => {
  const { t } = useI18n()
  const pathname = usePathname()

  const routeCol = LINKS.find((l) => isActive(pathname, l.href))?.col ?? -1
  // Move the pill the moment a tab is tapped, before the new route has loaded.
  const [pending, setPending] = useState<null | number>(null)
  useEffect(() => setPending(null), [pathname])
  const activeCol = pending ?? routeCol

  // A board or a mind map fills the whole screen with its own toolbar.
  if (/^\/(whiteboards|mindmaps)\/[^/]+/.test(pathname)) return null

  return (
    <nav
      aria-label={t('nav.main')}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] lg:hidden"
    >
      <div
        className="pointer-events-auto relative mx-auto grid h-16 max-w-md grid-cols-5 items-stretch rounded-3xl border bg-card/85 px-1 shadow-[0_10px_32px_-8px_rgb(0_0_0/0.22)] backdrop-blur-xl [--d:1] rtl:[--d:-1]"
        style={{ ['--i' as string]: Math.max(activeCol, 0) }}
      >
        {/* Sliding highlight: a soft pill plus a small bar on the top edge. */}
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-y-1.5 start-1 w-[calc((100%-0.5rem)/5)] transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.3,1.25,0.4,1)] motion-reduce:transition-none',
            activeCol < 0 && 'opacity-0',
          )}
          style={{ transform: 'translateX(calc(var(--i) * 100% * var(--d)))' }}
        >
          <span className="absolute inset-x-1.5 inset-y-0 rounded-2xl bg-primary/12" />
          <span className="absolute inset-x-0 -top-1.5 mx-auto h-1 w-7 rounded-b-full bg-primary" />
        </span>

        {LINKS.map(({ col, href, icon: Icon, label }) => {
          const active = col === activeCol
          return (
            <Link
              aria-current={active ? 'page' : undefined}
              className={cn(TAB, active && 'text-primary')}
              href={href}
              key={href}
              onClick={() => setPending(col)}
              style={{ gridColumn: col + 1, gridRow: 1 }}
            >
              <span className={cn(ICON, active && '-translate-y-0.5 scale-110')}>
                <Icon aria-hidden className="size-[1.4rem]" strokeWidth={active ? 2.3 : 1.8} />
              </span>
              {t(label)}
            </Link>
          )
        })}

        <div className="relative z-10 flex items-start justify-center" style={{ gridColumn: 3, gridRow: 1 }}>
          <button
            aria-label={t('quick.new')}
            className="-mt-[1.4rem] grid size-[3.25rem] cursor-pointer place-items-center rounded-2xl bg-gradient-to-br from-primary to-primary/75 text-primary-foreground shadow-[0_8px_20px_-4px_color-mix(in_oklab,var(--primary)_65%,transparent)] ring-4 ring-background outline-none transition-transform duration-300 ease-[cubic-bezier(0.3,1.4,0.5,1)] focus-visible:ring-ring active:scale-90 active:rotate-90 motion-reduce:transition-none"
            onClick={() => window.dispatchEvent(new Event(QUICK_CREATE_EVENT))}
            title={t('quick.new')}
            type="button"
          >
            <Plus aria-hidden className="size-6" strokeWidth={2.4} />
          </button>
        </div>

        <button
          className={cn(TAB, 'cursor-pointer')}
          onClick={onMore}
          style={{ gridColumn: 5, gridRow: 1 }}
          type="button"
        >
          <span className={ICON}>
            <Menu aria-hidden className="size-[1.4rem]" strokeWidth={1.8} />
          </span>
          {t('nav.more')}
        </button>
      </div>
    </nav>
  )
}
