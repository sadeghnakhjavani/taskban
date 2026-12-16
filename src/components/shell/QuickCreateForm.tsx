'use client'

import { Loader2 } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import React from 'react'

import { QuickNote } from '@/app/(app)/(workspace)/notes/KeepNotes'
import { NewMindmap } from '@/app/(app)/(workspace)/mindmaps/MindmapControls'
import { NewWhiteboard } from '@/app/(app)/(workspace)/whiteboards/WhiteboardControls'
import type { QuickCreateContext } from '@/app/(app)/quick-create/route'
import { NewTaskDialog } from '@/components/board/NewTaskDialog'
import { ReminderDialog } from '@/components/calendar/ReminderDialog'
import { MeetingDialog } from '@/components/meetings/MeetingDialog'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { dueOn } from '@/lib/calendar'
import { useI18n } from '@/providers/I18n'

import type { QuickKind } from './QuickCreate'

const today = (hour: number) => new Date(new Date().setHours(hour, 0, 0, 0)).toISOString()

/** The form of a "+" menu item, over the page the user is on: the page itself never changes. */
export const QuickCreateForm: React.FC<{
  /** Null while it loads. */
  ctx: null | QuickCreateContext
  kind: QuickKind
  onClose: () => void
}> = ({ ctx, kind, onClose }) => {
  const { dir, t } = useI18n()
  const router = useRouter()
  const pathname = usePathname()

  // These two need nothing from the server.
  if (kind === 'reminder')
    // Noon keeps an all-day reminder on its day in any nearby time zone.
    return <ReminderDialog canDelete={false} canEdit initialStart={today(12)} onClose={onClose} />
  if (kind === 'mindmap') return <NewMindmap onClose={onClose} />

  if (!ctx)
    return (
      <Dialog onOpenChange={(open) => !open && onClose()} open>
        <DialogContent
          aria-describedby={undefined}
          className="place-items-center rounded-3xl p-8 sm:w-auto"
          dir={dir}
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">{t('quick.new')}</DialogTitle>
          <Loader2 aria-hidden className="size-6 animate-spin text-primary" />
        </DialogContent>
      </Dialog>
    )

  if (kind === 'whiteboard') return <NewWhiteboard onClose={onClose} projects={ctx.whiteboardProjects} />

  if (kind !== 'task' && kind !== 'meeting')
    return (
      <QuickNote
        canCreate={ctx.canCreateNote}
        colleagues={ctx.colleagues}
        initialLabels={ctx.noteLabels}
        me={ctx.me}
        onCreated={() => router.refresh()}
        onDone={onClose}
        type={kind}
      />
    )

  if (kind === 'meeting') {
    // The same form as the meetings page: in the current workspace, and the project is optional.
    const workspace = ctx.workspaces.find((w) => w.id === ctx.workspaceId)
    return (
      <MeetingDialog
        meId={ctx.me.id}
        onClose={onClose}
        people={workspace?.people ?? []}
        projects={workspace?.projects ?? []}
        stay
        workspaceId={ctx.workspaceId}
      />
    )
  }

  // On a project's page, that project is chosen first; the form's project chip changes it.
  const here = Number(/^\/projects\/(\d+)/.exec(pathname)?.[1])
  return (
    <NewTaskDialog
      initialDue={dueOn(new Date(), null)}
      initialProjectId={here}
      meId={ctx.me.id}
      onClose={onClose}
      projects={ctx.projects}
    />
  )
}
