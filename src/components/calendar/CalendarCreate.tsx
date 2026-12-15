'use client'

import { BellRing, SquareCheckBig, Users } from 'lucide-react'
import React, { useState } from 'react'

import { formatLongDay } from '@/components/board/DuePicker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/native-select'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

export type CreateKind = 'meeting' | 'reminder' | 'task'

/** What to make on a day, and in which project: three big buttons under a project picker. */
export const CalendarCreate: React.FC<{
  day: Date
  /** Chosen at first, instead of the first project. */
  initialProjectId?: number
  /** Already chosen (from the quick-create button): only the project is asked. */
  kind?: CreateKind
  onClose: () => void
  onPick: (what: CreateKind, projectId: number) => void
  projects: { id: number; name: string }[]
}> = ({ day, initialProjectId, kind, onClose, onPick, projects }) => {
  const { dir, locale, t } = useI18n()
  const [projectId, setProjectId] = useState(initialProjectId ?? projects[0]?.id ?? 0)
  const kinds = [
    [
      'reminder',
      BellRing,
      'calendar.reminder.new',
      'bg-amber-500/12 text-amber-700 dark:text-amber-300',
    ],
    ['task', SquareCheckBig, 'calendar.task.new', 'bg-primary/10 text-primary'],
    ['meeting', Users, 'meetings.new', 'bg-orange-500/12 text-orange-700 dark:text-orange-300'],
  ] as const

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent aria-describedby={undefined} className="rounded-3xl sm:max-w-md" dir={dir}>
        <DialogHeader>
          <DialogTitle className="text-start">{formatLongDay(day, locale)}</DialogTitle>
        </DialogHeader>
        {projects.length || kind === 'reminder' || !kind ? (
          <>
            {/* Reminders are personal: only a task or a meeting belongs to a project. */}
            {projects.length > 0 && kind !== 'reminder' && (
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                {t('mycal.create.where')}
                <NativeSelect
                  onChange={(e) => setProjectId(Number(e.target.value))}
                  value={projectId}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            )}
            {kind && (
              <Button
                className="h-11 rounded-xl"
                onClick={() => onPick(kind, kind === 'reminder' ? 0 : projectId)}
                type="button"
              >
                {t(kinds.find((k) => k[0] === kind)![2])}
              </Button>
            )}
            <div className={cn('grid grid-cols-3 gap-2', kind && 'hidden')}>
              {kinds.map(([what, Icon, label, tone]) => (
                <button
                  className="tb-lift flex cursor-pointer flex-col disabled:cursor-default disabled:opacity-40 items-center gap-2 rounded-2xl border bg-card p-3 text-center text-sm font-semibold hover:border-primary/40"
                  key={what}
                  disabled={what !== 'reminder' && !projects.length}
                  onClick={() => onPick(what, what === 'reminder' ? 0 : projectId)}
                  type="button"
                >
                  <span className={cn('grid size-11 place-items-center rounded-xl', tone)}>
                    <Icon aria-hidden className="size-5" />
                  </span>
                  {t(label)}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('mycal.create.none')}</p>
        )}
      </DialogContent>
    </Dialog>
  )
}
