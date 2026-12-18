'use client'

import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  BadgeCheck,
  CalendarArrowDown,
  CalendarClock,
  CircleCheck,
  CircleDot,
  FolderInput,
  History,
  ListChecks,
  Loader2,
  MessageSquareText,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Tag,
  TextAlignStart,
  UserRound,
  UserRoundCheck,
  X,
  type LucideIcon,
} from 'lucide-react'
import React, { useEffect, useState } from 'react'

import type {
  HistoryChange,
  HistoryEntry,
  HistoryPerson,
  HistoryRef,
} from '@/app/(app)/taskHistory'
import { taskHistory } from '@/app/(app)/taskHistory'
import { Avatar } from '@/components/shell/Avatar'
import { ProjectAvatar } from '@/components/shell/ProjectAvatar'
import {
  Dialog,
  DIALOG_FLUSH,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import type { MessageKey } from '@/lib/i18n/messages'
import { timeAgo } from '@/lib/i18n/relative'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { dueLabel } from './DuePicker'
import { LabelIcon } from './entityIcons'
import { PriorityBadge } from './PriorityBadge'
import { PRIORITY_LABEL } from './priority'
import { STATUS_COLOR, STATUS_LABEL, type TaskStatus } from './status'

const colorOf = (color?: null | string) =>
  color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : 'var(--primary)'

/** A board status as a small coloured pill. */
const StatusPill: React.FC<{ status: TaskStatus }> = ({ status }) => {
  const { t } = useI18n()
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold">
      <CircleDot aria-hidden className="size-3.5 shrink-0" style={{ color: STATUS_COLOR[status] }} />
      {t(STATUS_LABEL[status])}
    </span>
  )
}

/** A label or project as a small pill; a project shows its own picture, struck through when deleted since. */
const Pill: React.FC<{
  icon?: typeof LabelIcon
  item: HistoryRef | null
  project?: boolean
  removed?: boolean
}> = ({ icon: Icon, item, project, removed }) => {
  const { t } = useI18n()
  if (!item) return <span className="text-muted-foreground">—</span>
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold',
        removed && 'line-through decoration-foreground/40 opacity-70',
      )}
    >
      {project ? (
        <ProjectAvatar
          className="size-4 rounded-[5px] text-[0.5rem]"
          name={item.name ?? ''}
          src={item.avatarUrl}
        />
      ) : Icon ? (
        <Icon aria-hidden className="size-3.5 shrink-0" style={{ color: colorOf(item.color) }} />
      ) : (
        <span
          aria-hidden
          className="size-2 shrink-0 rounded-full"
          style={{ background: colorOf(item.color) }}
        />
      )}
      <span className="truncate" dir="auto">
        {item.name ?? t('history.deleted')}
      </span>
    </span>
  )
}

const Person: React.FC<{ person: HistoryPerson; removed?: boolean }> = ({ person, removed }) => {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full bg-muted py-0.5 ps-0.5 pe-2 text-xs font-semibold',
        removed && 'line-through decoration-foreground/40 opacity-70',
      )}
    >
      <Avatar className="size-5" id={person.id} name={person.name} src={person.avatarUrl} />
      <span dir="auto">{person.name ?? t('history.deleted')}</span>
    </span>
  )
}

/** One change: an icon, what changed, and the values. */
const Row: React.FC<{ children: React.ReactNode; icon: LucideIcon; label: MessageKey }> = ({
  children,
  icon: Icon,
  label,
}) => {
  const { t } = useI18n()
  return (
    <li className="flex items-start gap-2 text-sm leading-7">
      <Icon aria-hidden className="mt-1.5 size-4 shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-muted-foreground">{t(label)}</span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</span>
    </li>
  )
}

const Arrow = () => <span className="inline-block text-muted-foreground rtl:rotate-180">→</span>

const AddedRemoved = <T,>({
  added,
  removed,
  render,
}: {
  added: T[]
  removed: T[]
  render: (item: T, removed: boolean) => React.ReactNode // eslint-disable-line no-unused-vars
}) => (
  <>
    {added.map((item, i) => (
      <span key={`a${i}`} className="inline-flex items-center gap-1">
        <Plus aria-hidden className="size-3 text-muted-foreground" />
        {render(item, false)}
      </span>
    ))}
    {removed.map((item, i) => (
      <span key={`r${i}`} className="inline-flex items-center gap-1">
        <X aria-hidden className="size-3 text-muted-foreground" />
        {render(item, true)}
      </span>
    ))}
  </>
)

const Change: React.FC<{ change: HistoryChange }> = ({ change }) => {
  const { locale, t } = useI18n()
  const text = (value: null | string) =>
    value ? (
      <span className="font-medium [overflow-wrap:anywhere]" dir="auto">
        {value}
      </span>
    ) : (
      <span className="text-muted-foreground">{t('history.empty')}</span>
    )
  const due = (value: null | string) => text(value ? dueLabel(new Date(value), locale) : null)

  switch (change.type) {
    case 'title':
      return (
        <Row icon={Pencil} label="history.title.field">
          <span className="text-muted-foreground line-through decoration-foreground/30">
            {text(change.from)}
          </span>
          <Arrow />
          {text(change.to)}
        </Row>
      )
    case 'description':
      return (
        <Row icon={TextAlignStart} label="history.description">
          {change.to ? (
            <span className="line-clamp-3 text-foreground/90 [overflow-wrap:anywhere]" dir="auto">
              {change.to}
            </span>
          ) : (
            <span className="text-muted-foreground">{t('history.cleared')}</span>
          )}
        </Row>
      )
    case 'priority':
      return (
        <Row icon={CircleDot} label="history.priority">
          <PriorityBadge
            label={t(PRIORITY_LABEL[change.from])}
            priority={change.from}
            title={t('ptasks.priority')}
          />
          <Arrow />
          <PriorityBadge
            label={t(PRIORITY_LABEL[change.to])}
            priority={change.to}
            title={t('ptasks.priority')}
          />
        </Row>
      )
    case 'due':
      return (
        <Row icon={CalendarClock} label="history.due">
          {due(change.from)}
          <Arrow />
          {due(change.to)}
        </Row>
      )
    case 'start':
      return (
        <Row icon={CalendarArrowDown} label="history.start">
          {due(change.from)}
          <Arrow />
          {due(change.to)}
        </Row>
      )
    case 'assignees':
      return (
        <Row icon={UserRound} label="history.assignees">
          <AddedRemoved
            added={change.added}
            removed={change.removed}
            render={(p, removed) => <Person person={p} removed={removed} />}
          />
        </Row>
      )
    case 'labels':
      return (
        <Row icon={Tag} label="history.labels">
          <AddedRemoved
            added={change.added}
            removed={change.removed}
            render={(l, removed) => <Pill icon={LabelIcon} item={l} removed={removed} />}
          />
        </Row>
      )
    case 'attachments':
      return (
        <Row icon={Paperclip} label="history.attachments">
          <AddedRemoved
            added={change.added}
            removed={change.removed}
            render={(f, removed) => (
              <span
                className={cn(
                  'font-medium [overflow-wrap:anywhere]',
                  removed && 'line-through opacity-70',
                )}
                dir="auto"
              >
                {f.name ?? t('history.deleted')}
              </span>
            )}
          />
        </Row>
      )
    case 'status':
      return (
        <Row icon={ArrowLeftRight} label="history.stage">
          <StatusPill status={change.from} />
          <Arrow />
          <StatusPill status={change.to} />
        </Row>
      )
    case 'approvers':
    case 'approvals':
      return (
        <Row
          icon={change.type === 'approvers' ? UserRoundCheck : BadgeCheck}
          label={change.type === 'approvers' ? 'history.approvers' : 'history.approvals'}
        >
          <AddedRemoved
            added={change.added}
            removed={change.removed}
            render={(p, removed) => <Person person={p} removed={removed} />}
          />
        </Row>
      )
    case 'approved':
      return (
        <Row icon={BadgeCheck} label="history.status">
          <span
            className={cn(
              'rounded-md px-1.5 py-0.5 text-xs font-semibold',
              change.to
                ? 'bg-success/12 text-success-foreground'
                : 'bg-muted text-foreground/80',
            )}
          >
            {t(change.to ? 'history.approved' : 'history.unapproved')}
          </span>
        </Row>
      )
    case 'project':
      return (
        <Row icon={FolderInput} label="history.project">
          <Pill item={change.from} project />
          <Arrow />
          <Pill item={change.to} project />
        </Row>
      )
    case 'completed':
      return (
        <Row icon={CircleCheck} label="history.status">
          <span
            className={cn(
              'rounded-md px-1.5 py-0.5 text-xs font-semibold',
              change.to
                ? 'bg-success/12 text-success-foreground'
                : 'bg-muted text-foreground/80',
            )}
          >
            {t(change.to ? 'history.done' : 'history.reopened')}
          </span>
        </Row>
      )
    case 'archived':
      return (
        <Row icon={change.to ? Archive : ArchiveRestore} label="history.status">
          <span className="font-medium">
            {t(change.to ? 'history.archived' : 'history.restored')}
          </span>
        </Row>
      )
    case 'pinned':
      return (
        <Row icon={change.to ? Pin : PinOff} label="history.status">
          <span className="font-medium">{t(change.to ? 'history.pinned' : 'history.unpinned')}</span>
        </Row>
      )
    case 'checklist':
      return (
        <Row icon={ListChecks} label="history.checklist">
          <span className="flex min-w-0 flex-col gap-0.5">
            {(
              [
                ['added', change.added],
                ['done', change.done],
                ['undone', change.undone],
                ['removed', change.removed],
              ] as const
            ).map(([kind, texts]) =>
              texts.map((item, i) => (
                <span key={`${kind}${i}`} className="flex items-start gap-1.5">
                  <span
                    className={cn(
                      'shrink-0 rounded px-1 text-[0.7rem] font-medium',
                      kind === 'added' && 'bg-muted text-foreground',
                      kind === 'done' && 'bg-success/12 text-success-foreground',
                      kind === 'undone' && 'bg-warning/12 text-warning-foreground',
                      kind === 'removed' && 'bg-destructive/10 text-destructive',
                    )}
                  >
                    {t(`history.checklist.${kind}` as MessageKey)}
                  </span>
                  <span
                    className={cn(
                      '[overflow-wrap:anywhere]',
                      kind === 'removed' && 'line-through opacity-70',
                    )}
                    dir="auto"
                  >
                    {item}
                  </span>
                </span>
              )),
            )}
          </span>
        </Row>
      )
  }
}

/**
 * The card's change log as a timeline: who did what and when, newest first, with comments in
 * between. Opened from the clock button in the card form's header.
 */
export const TaskHistoryDialog: React.FC<{
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  open: boolean
  taskId: number
  title: string
}> = ({ onOpenChange, open, taskId, title }) => {
  const { dir, locale, t } = useI18n()
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!open) return
    let live = true
    setFailed(false)
    taskHistory(taskId)
      .then((result) => {
        if (!live) return
        if (result) setEntries(result)
        else setFailed(true)
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [open, taskId])

  const stamp = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR' : 'en-US', {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    weekday: 'long',
  })

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className={cn(
          'flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-3xl sm:max-w-xl',
          DIALOG_FLUSH,
        )}
        dir={dir}
      >
        <header className="flex items-start gap-3 border-b px-6 pt-5 pb-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <History aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-start">{t('history.title')}</DialogTitle>
            <DialogDescription className="truncate text-start" dir="auto">
              {title}
            </DialogDescription>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {failed ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t('common.error')}</p>
          ) : entries === null ? (
            <div className="grid place-items-center py-12 text-muted-foreground">
              <Loader2 aria-hidden className="size-6 animate-spin" />
            </div>
          ) : !entries.length ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t('history.none')}</p>
          ) : (
            <ol className="relative flex flex-col gap-5 before:absolute before:inset-y-3 before:start-[1.125rem] before:w-px before:bg-border">
              {entries.map((entry) => {
                const name = entry.actor?.name ?? t('history.system')
                return (
                  <li key={entry.id} className="relative flex gap-3">
                    <span className="relative z-10 shrink-0 rounded-full bg-background p-0.5">
                      {entry.actor ? (
                        <Avatar
                          className="size-8"
                          id={entry.actor.id}
                          name={entry.actor.name}
                          src={entry.actor.avatarUrl}
                        />
                      ) : (
                        <span className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
                          <History aria-hidden className="size-4" />
                        </span>
                      )}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-2xl bg-muted/60 px-3.5 py-2">
                        <span className="text-sm font-medium" dir="auto">
                          {name}
                        </span>
                        <time
                          className="text-xs text-muted-foreground"
                          dateTime={entry.at}
                          title={entry.at}
                        >
                          {stamp.format(new Date(entry.at))} · {timeAgo(entry.at, locale)}
                        </time>
                      </div>
                      <div className="px-1">
                        {entry.kind === 'create' && (
                          <p className="flex flex-wrap items-center gap-1.5 text-sm leading-7">
                            <Plus
                              aria-hidden
                              className="size-4 text-muted-foreground"
                            />
                            <span className="text-muted-foreground">{t('history.created')}</span>
                            {entry.project && <Pill item={entry.project} project />}
                          </p>
                        )}
                        {entry.kind === 'comment' && (
                          <div className="flex items-start gap-2 text-sm leading-7">
                            <MessageSquareText
                              aria-hidden
                              className="mt-1.5 size-4 shrink-0 text-muted-foreground"
                            />
                            <p
                              className="min-w-0 rounded-xl border bg-card px-3 py-1.5 whitespace-pre-line [overflow-wrap:anywhere]"
                              dir="auto"
                            >
                              {entry.text}
                            </p>
                          </div>
                        )}
                        {entry.kind === 'update' && (
                          <ul className="flex flex-col gap-1">
                            {entry.changes.map((change, i) => (
                              <Change key={i} change={change} />
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
