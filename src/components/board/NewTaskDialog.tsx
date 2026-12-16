'use client'

import React, { useState } from 'react'

import type { ReminderProject } from '@/components/calendar/MyCalendar'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useI18n } from '@/providers/I18n'

import { CardDialog } from './CardDialog'

/**
 * A new card made away from a board (calendar, the "+" menu, the Tasks page): the card form with
 * its project as a chip in the form, which the user can change there.
 */
export const NewTaskDialog: React.FC<{
  initialDue?: string
  /** Chosen at first (e.g. the project whose page the user is on); else the first project. */
  initialProjectId?: number
  meId: number
  onClose: () => void
  projects: ReminderProject[]
}> = ({ initialDue, initialProjectId, meId, onClose, projects }) => {
  const { dir, t } = useI18n()
  const [projectId, setProjectId] = useState(() =>
    projects.some((p) => p.id === initialProjectId) ? initialProjectId! : projects[0]?.id,
  )
  const project = projects.find((p) => p.id === projectId)
  if (!project)
    return (
      <Dialog onOpenChange={(open) => !open && onClose()} open>
        <DialogContent aria-describedby={undefined} className="rounded-3xl sm:max-w-md" dir={dir}>
          <DialogTitle className="text-start">{t('calendar.task.new')}</DialogTitle>
          <p className="text-sm text-muted-foreground">{t('mycal.create.none')}</p>
        </DialogContent>
      </Dialog>
    )
  return (
    <CardDialog
      canEdit
      initialDue={initialDue}
      isAdmin={project.isAdmin}
      labels={project.labels}
      meId={meId}
      members={project.members}
      onOpenChange={(open) => !open && onClose()}
      projectChoice={{ onChange: setProjectId, projects }}
      projectId={project.id}
      status="todo"
    />
  )
}
