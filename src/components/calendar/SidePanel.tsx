'use client'

import { ChevronDown, PanelRightClose, PanelRightOpen } from 'lucide-react'
import React, { useId } from 'react'

import { useBoolPref } from '@/components/board/boardPrefs'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

// Whole class names, so Tailwind finds them.
const BREAKPOINT = {
  lg: {
    chevron: 'lg:hidden',
    closed: 'lg:w-12 lg:items-center lg:p-1.5',
    header: 'lg:flex-col-reverse',
    icon: 'lg:block',
    open: 'lg:w-60',
    title: 'lg:[writing-mode:vertical-rl]',
  },
  xl: {
    chevron: 'xl:hidden',
    closed: 'xl:w-12 xl:items-center xl:p-1.5',
    header: 'xl:flex-col-reverse',
    icon: 'xl:block',
    open: 'xl:w-60',
    title: 'xl:[writing-mode:vertical-rl]',
  },
}

/**
 * The column beside a calendar's grid. Collapsed it is a narrow strip (a single bar where the
 * columns stack), and the grid takes the room. The choice is remembered on this device.
 */
export const SidePanel: React.FC<{
  at: 'lg' | 'xl'
  children: React.ReactNode
  className?: string
  /** Names the remembered choice. */
  id: string
  title: string
}> = ({ at, children, className, id, title }) => {
  const { t } = useI18n()
  const [collapsed, setCollapsed] = useBoolPref(`taskban:calendar-panel:${id}`, false)
  const bodyId = useId()
  const css = BREAKPOINT[at]
  const label = t(collapsed ? 'calendar.panel.show' : 'calendar.panel.hide')

  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col gap-3 rounded-2xl border bg-card p-3',
        className,
        collapsed ? css.closed : css.open,
      )}
    >
      <button
        aria-controls={bodyId}
        aria-expanded={!collapsed}
        aria-label={`${label}: ${title}`}
        className={cn(
          'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg text-start text-sm font-bold hover:text-primary',
          collapsed && css.header,
        )}
        data-shortcut="panel"
        onClick={() => setCollapsed(!collapsed)}
        title={`${label} ( [ )`}
        type="button"
      >
        <span className={cn('truncate', collapsed && css.title)}>{title}</span>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground">
          {/* Side by side: a panel icon pointing at the screen edge. Stacked: a chevron. */}
          {collapsed ? (
            <PanelRightOpen
              aria-hidden
              className={cn('hidden size-4 rtl:-scale-x-100', css.icon)}
            />
          ) : (
            <PanelRightClose
              aria-hidden
              className={cn('hidden size-4 rtl:-scale-x-100', css.icon)}
            />
          )}
          <ChevronDown
            aria-hidden
            className={cn('size-4', !collapsed && 'rotate-180', css.chevron)}
          />
        </span>
      </button>
      <div className={cn('flex min-h-0 flex-col gap-3', collapsed && 'hidden')} id={bodyId}>
        {children}
      </div>
    </aside>
  )
}
