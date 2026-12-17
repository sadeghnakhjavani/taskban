'use client'

import React, { useEffect, useState } from 'react'

import { SHORTCUT_GROUPS, type ShortcutLine } from '@/lib/shortcuts'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

const Kbd: React.FC<{ children: string }> = ({ children }) => (
  <kbd className="inline-grid min-h-6 min-w-6 place-items-center rounded-md border border-b-2 bg-muted px-1.5 font-sans text-xs font-semibold">
    {children}
  </kbd>
)

const Keys: React.FC<{ apple: boolean; line: ShortcutLine }> = ({ apple, line }) => {
  const { t } = useI18n()
  return (
    <span className="flex shrink-0 items-center gap-1" dir="ltr">
      {line.keys.map((key, i) => (
        <React.Fragment key={key}>
          {i > 0 && (
            <span className="text-xs text-muted-foreground">
              {line.then ? t('shortcuts.then') : line.or ? '/' : '+'}
            </span>
          )}
          <Kbd>{key === 'Mod' ? (apple ? '⌘' : 'Ctrl') : key}</Kbd>
        </React.Fragment>
      ))}
    </span>
  )
}

/** The shortcuts, group by group (the `?` window and the help page). */
export const ShortcutList: React.FC<{ className?: string }> = ({ className }) => {
  const { t } = useI18n()
  const [apple, setApple] = useState(false)
  useEffect(() => setApple(/Mac|iPhone|iPad/.test(navigator.userAgent)), [])

  return (
    <div className={cn('gap-4 md:columns-2', className)}>
      {SHORTCUT_GROUPS.map((group) => (
        <section
          className="mb-4 break-inside-avoid rounded-2xl border bg-card p-4"
          key={group.title}
        >
          <h3 className="mb-2 text-sm font-semibold">{t(group.title)}</h3>
          <ul className="flex flex-col divide-y">
            {group.items.map((line) => (
              <li
                className="flex min-h-10 items-center justify-between gap-3 py-1.5 text-sm"
                key={line.keys.join() + line.label}
              >
                <span>{t(line.label, line.name ? { name: t(line.name) } : undefined)}</span>
                <Keys apple={apple} line={line} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
