import {
  CalendarDays,
  FolderKanban,
  Keyboard,
  LayoutList,
  Network,
  NotebookPen,
  PenTool,
  Radar,
  SquareCheckBig,
  UserRound,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { Card, PageHeader } from '@/components/shell/Page'
import { ShortcutList } from '@/components/shell/ShortcutList'
import { HELP_SECTIONS, type HelpIcon } from '@/lib/helpContent'

import { pageContext } from '../session'

export const metadata: Metadata = { title: 'Help' }

const ICONS: Record<HelpIcon, LucideIcon> = {
  account: UserRound,
  calendar: CalendarDays,
  card: SquareCheckBig,
  meetings: Video,
  mindmaps: Network,
  notes: NotebookPen,
  projects: FolderKanban,
  radar: Radar,
  team: Users,
  whiteboard: PenTool,
}

/** What the app does, section by section, then every keyboard shortcut. */
export default async function HelpPage() {
  const { locale, t } = await pageContext()
  const heading = 'mb-4 flex items-center gap-2 text-lg font-semibold'

  return (
    <>
      <PageHeader subtitle={t('help.subtitle')} title={t('nav.help')} />
      <nav aria-label={t('nav.help')} className="mb-6 flex flex-wrap gap-2">
        {(
          [
            ['#features', LayoutList, 'help.features'],
            ['#shortcuts', Keyboard, 'shortcuts.title'],
          ] as const
        ).map(([href, Icon, label]) => (
          <a
            className="flex h-10 items-center gap-2 rounded-full border bg-card px-4 text-sm font-semibold hover:border-primary/40 hover:text-primary"
            href={href}
            key={href}
          >
            <Icon aria-hidden className="size-4" />
            {t(label)}
          </a>
        ))}
      </nav>

      <section className="scroll-mt-20" id="features">
        <h2 className={heading}>
          <LayoutList aria-hidden className="size-5 text-primary" />
          {t('help.features')}
        </h2>
        <div className="gap-4 lg:columns-2">
          {HELP_SECTIONS.map(({ href, icon, items, title }) => {
            const Icon = ICONS[icon]
            const name = (
              <>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Icon aria-hidden className="size-4" />
                </span>
                {title[locale]}
              </>
            )
            return (
              <Card className="mb-4 break-inside-avoid p-5" key={title.en}>
                <h3 className="mb-3 font-semibold">
                  {href ? (
                    <Link className="flex w-fit items-center gap-3 hover:text-primary" href={href}>
                      {name}
                    </Link>
                  ) : (
                    <span className="flex items-center gap-3">{name}</span>
                  )}
                </h3>
                <ul className="flex list-disc flex-col gap-2 ps-5 text-sm leading-7 marker:text-muted-foreground">
                  {items.map((item) => (
                    <li key={item.en}>{item[locale]}</li>
                  ))}
                </ul>
              </Card>
            )
          })}
        </div>
      </section>

      <section className="mt-8 scroll-mt-20" id="shortcuts">
        <h2 className={heading}>
          <Keyboard aria-hidden className="size-5 text-primary" />
          {t('shortcuts.title')}
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">{t('shortcuts.hint')}</p>
        <ShortcutList />
      </section>
    </>
  )
}
