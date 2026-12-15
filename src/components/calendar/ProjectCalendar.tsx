'use client'

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  AtSign,
  BellRing,
  Cake,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  SquareCheckBig,
  Tag,
  Users,
  Repeat,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { CardDialog } from '@/components/board/CardDialog'
import { CardLauncher } from '@/components/board/CardLauncher'
import {
  EN_DAYS,
  FA_DAYS,
  formatLongDay,
  formatTime,
  startOfDay,
  ymd,
} from '@/components/board/DuePicker'
import { ScheduleList } from './CalendarRange'
import { type CalItem, ViewSwitch } from './CalendarViews'
import { DateJump, dateOf } from './DateJump'
import { MultiFilter } from '@/components/board/MultiFilter'
import { useFilterFold } from '@/components/ui/filter-bar'
import type { ProjectTask, ProjectTaskData } from '@/components/board/ProjectTasks'
import { STATUS_COLOR, STATUS_LABEL, STATUSES } from '@/components/board/status'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  type Birthday,
  dayKey,
  dueOn,
  eventDays,
  isBirthday,
  monthGrid,
  shiftDays,
} from '@/lib/calendar'
import { localizeDigits } from '@/lib/i18n/digits'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import type { PlannedRow } from '@/lib/series'

import { ReminderDialog, type ReminderItem } from './ReminderDialog'
import { SidePanel } from './SidePanel'

export type CalendarProps = ProjectTaskData & {
  birthdays: Birthday[]
  canEdit: boolean
  reminders: ReminderItem[]
  isAdmin: boolean
  /** Repeating tasks' next occurrences, not created yet. */
  planned?: PlannedRow[]
  projectId: number
}

/** Rows a day cell shows before "+n". */
const CELL_ROWS = 3
/** How far ahead the "upcoming" list looks. */
const AHEAD_DAYS = 30

type Entry =
  | { key: string; kind: 'birthday'; name: string }
  | { key: string; kind: 'planned'; planned: PlannedRow }
  | { key: string; kind: 'reminder'; reminder: ReminderItem }
  | { key: string; kind: 'task'; task: ProjectTask }

/**
 * What happens on each day of the project: cards on their due day, events, holidays and
 * birthdays. Jalali months and Saturday weeks in Persian. Drawn in the browser only, because
 * "today" and day boundaries follow the viewer's clock.
 */
export const ProjectCalendar: React.FC<CalendarProps> = (props) => {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  if (!now) return <div aria-busy className="h-[32rem] animate-pulse rounded-2xl border bg-card" />
  return <Calendar {...props} now={now} />
}

const Calendar: React.FC<CalendarProps & { now: Date }> = ({
  birthdays,
  canEdit,
  isAdmin,
  labels,
  meId,
  members,
  now,
  planned,
  projectId,
  reminders,
  tasks,
}) => {
  const { dir, locale, t } = useI18n()
  const router = useRouter()
  const today = startOfDay(now)
  const [view, setView] = useState<'month' | 'upcoming'>('month')
  const [month, setMonth] = useState(() => ymd(now, locale))
  // The picked day is the month's own `d`, so the title and the grid never disagree.
  const selected = dateOf(month.y, month.m, month.d, locale)
  const setSelected = (day: Date) => setMonth(ymd(day, locale))
  const [assignee, setAssignee] = useState<string[]>([])
  const [label, setLabel] = useState<string[]>([])
  const [stage, setStage] = useState<string[]>([])
  const [openTask, setOpenTask] = useState<null | number>(null)
  const [openReminder, setOpenReminder] = useState<null | ReminderItem>(null)
  /** The day whose full list is open, and the day something new is being added to. */
  const [dayOpen, setDayOpen] = useState<Date | null>(null)
  const [adding, setAdding] = useState<null | { day: Date; what: 'task' }>(null)
  const [dragging, setDragging] = useState<null | ProjectTask>(null)
  // Due dates dropped here, shown until the server's data arrives.
  const [moved, setMoved] = useState<Record<number, string>>({})
  useEffect(() => setMoved({}), [tasks])

  const shown = useMemo(
    () =>
      tasks
        .map((task) => (task.id in moved ? { ...task, dueDate: moved[task.id]! } : task))
        .filter(
          (task) =>
            (!assignee.length || task.assignees.some((id) => assignee.includes(String(id)))) &&
            (!label.length || task.labels.some((id) => label.includes(String(id)))) &&
            (!stage.length || stage.includes(task.status)),
        ),
    [tasks, moved, assignee, label, stage],
  )
  const done = (task: ProjectTask) => task.status === 'done' || task.completed
  const overdue = (task: ProjectTask) =>
    !!task.dueDate && !done(task) && new Date(task.dueDate) < now
  const unscheduled = shown.filter((task) => !task.dueDate && !done(task))

  // Reminders and cards by day; holidays apart, because they also tint the day.
  const { byDay, holidays } = useMemo(() => {
    const byDay = new Map<string, Entry[]>()
    const holidays = new Map<string, string[]>()
    for (const reminder of [...reminders].sort((a, b) => a.start.localeCompare(b.start)))
      for (const day of eventDays(reminder.start, reminder.end)) {
        const key = dayKey(day)
        if (reminder.holiday) holidays.set(key, [...(holidays.get(key) ?? []), reminder.title])
        else
          byDay.set(key, [
            ...(byDay.get(key) ?? []),
            { key: `r${reminder.id}@${reminder.start}`, kind: 'reminder', reminder },
          ])
      }
    for (const task of [...shown].sort((a, b) =>
      (a.dueDate ?? '').localeCompare(b.dueDate ?? ''),
    )) {
      if (!task.dueDate) continue
      const key = dayKey(new Date(task.dueDate))
      byDay.set(key, [...(byDay.get(key) ?? []), { key: `t${task.id}`, kind: 'task', task }])
    }
    for (const p of planned ?? []) {
      // Filtered like cards: by who it will be assigned to.
      if (assignee.length && !p.assignees.some((id) => assignee.includes(String(id)))) continue
      if (stage.length && !stage.includes('todo')) continue
      const key = dayKey(new Date(p.at))
      byDay.set(key, [
        ...(byDay.get(key) ?? []),
        { key: `p${p.seriesId}@${p.at}`, kind: 'planned', planned: p },
      ])
    }
    return { byDay, holidays }
  }, [reminders, shown, planned, assignee, stage])

  const entriesOf = (day: Date): Entry[] => [
    ...birthdays
      .filter((b) => isBirthday(day, b, locale))
      .map((b) => ({ key: `b${b.id}`, kind: 'birthday' as const, name: b.name })),
    ...(byDay.get(dayKey(day)) ?? []),
  ]
  /** Friday in Iran; Saturday and Sunday elsewhere. */
  const weekend = (day: Date) =>
    locale === 'fa' ? day.getDay() === 5 : day.getDay() === 0 || day.getDay() === 6

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  )
  const drop = async ({ active, over }: DragEndEvent) => {
    const task = dragging
    setDragging(null)
    if (!task || !over || !active) return
    const day = new Date(over.data.current!.time as number)
    if (task.dueDate && dayKey(new Date(task.dueDate)) === dayKey(day)) return
    const dueDate = dueOn(day, task.dueDate)
    setMoved((m) => ({ ...m, [task.id]: dueDate }))
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        body: JSON.stringify({ dueDate }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'PATCH',
      })
      const answer = (await res.json().catch(() => ({}))) as { errors?: { message?: string }[] }
      if (!res.ok) throw new Error(answer.errors?.[0]?.message || t('common.error'))
      router.refresh()
    } catch (err) {
      setMoved((m) => {
        const copy = { ...m }
        delete copy[task.id]
        return copy
      })
      toast.error(err instanceof Error ? err.message : t('common.error'))
    }
  }

  const digits = (n: number) => localizeDigits(String(n), locale)
  const time = (iso: string) => {
    const d = new Date(iso)
    return formatTime(d.getHours() * 60 + d.getMinutes(), locale)
  }
  const step = (delta: number) =>
    setMonth((v) => {
      const m = v.m + delta
      return m < 1 ? { ...v, m: 12, y: v.y - 1 } : m > 12 ? { ...v, m: 1, y: v.y + 1 } : { ...v, m }
    })
  const goToday = () => setSelected(today)

  /** One line of a day: a card, a reminder or a birthday. */
  const chip = (entry: Entry, full = false) => {
    const base = cn(
      'flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 text-start text-xs font-medium',
      full ? 'min-h-11 bg-muted/60 px-3 text-sm' : 'h-6',
    )
    if (entry.kind === 'birthday')
      return (
        <span
          className={cn(base, 'bg-pink-500/10 text-pink-700 dark:text-pink-300')}
          key={entry.key}
        >
          <Cake aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{t('calendar.birthday', { name: entry.name })}</span>
        </span>
      )
    if (entry.kind === 'planned')
      return (
        <span
          className={cn(
            base,
            'bg-primary/5 text-primary opacity-70 outline-1 -outline-offset-1 outline-dashed outline-primary/40',
          )}
          key={entry.key}
          title={t('repeat.series.planned')}
        >
          <Repeat aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate" dir={dir}>
            {entry.planned.title}
          </span>
        </span>
      )
    if (entry.kind === 'reminder') {
      const { reminder } = entry
      return (
        <button
          className={cn(
            base,
            'cursor-pointer bg-amber-500/12 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300',
          )}
          key={entry.key}
          onClick={() => setOpenReminder(reminder)}
          title={reminder.title}
          type="button"
        >
          <BellRing aria-hidden className="size-3.5 shrink-0" />
          {!reminder.allDay && (
            <span className="shrink-0 tabular-nums">{time(reminder.start)}</span>
          )}
          <span className="truncate" dir={dir}>
            {reminder.title}
          </span>
          {reminder.mentions.length > 0 && (
            <AtSign
              aria-label={t('calendar.reminder.mentions')}
              className="ms-auto size-3 shrink-0 opacity-70"
            />
          )}
        </button>
      )
    }
    const { task } = entry
    return (
      <TaskChip
        className={cn(
          base,
          'border-s-[3px] bg-card shadow-xs hover:bg-muted',
          full && 'bg-muted/60',
          done(task) && 'text-muted-foreground line-through opacity-70',
          overdue(task) && 'bg-destructive/10 text-destructive-foreground hover:bg-destructive/15',
        )}
        color={overdue(task) ? '#ef4444' : STATUS_COLOR[task.status]}
        draggable={canEdit}
        key={entry.key}
        onOpen={() => setOpenTask(task.id)}
        task={task}
      />
    )
  }

  /** A day's one choice: a new task (reminders are personal and live on «My calendar»). */
  const addButtons = (day: Date) =>
    canEdit && (
      <div className="grid grid-cols-1 gap-2">
        {(
          [
            ['task', SquareCheckBig, 'calendar.task.new', 'bg-primary/10 text-primary'],
          ] as const
        ).map(([what, Icon, label, tone]) => (
          <button
            className="tb-lift flex cursor-pointer flex-col items-center gap-2 rounded-2xl border bg-card p-4 text-sm font-semibold hover:border-primary/40"
            key={what}
            onClick={() => {
              setDayOpen(null)
              setAdding({ day, what })
            }}
            type="button"
          >
            <span className={cn('grid size-11 place-items-center rounded-xl', tone)}>
              <Icon aria-hidden className="size-5" />
            </span>
            {t(label)}
          </button>
        ))}
      </div>
    )

  const dayList = (day: Date) => {
    const entries = entriesOf(day)
    return (
      <div className="tb-stagger flex flex-col gap-2">
        {addButtons(day)}
        {holidays.get(dayKey(day))?.map((title) => (
          <p className="text-sm font-semibold text-destructive-foreground" key={title}>
            {title}
          </p>
        ))}
        {entries.map((entry) => chip(entry, true))}
        {!entries.length && !canEdit && (
          <p className="text-sm text-muted-foreground">{t('calendar.day.empty')}</p>
        )}
      </div>
    )
  }

  const cell = (day: Date) => {
    const entries = entriesOf(day)
    const key = dayKey(day)
    const { d, m } = ymd(day, locale)
    const isToday = key === dayKey(today)
    const holiday = holidays.get(key)
    const off = weekend(day) || !!holiday
    return (
      <DayCell
        className={cn(
          'relative flex min-h-14 min-w-0 flex-col gap-1 border-e border-b p-1 md:min-h-32',
          off && 'bg-destructive/5',
          m !== month.m && 'bg-muted/40 text-muted-foreground',
          dayKey(selected) === key && 'ring-2 ring-primary ring-inset',
        )}
        day={day}
        key={key}
      >
        {/* The whole cell: picks the day (phone) or opens it. */}
        <button
          aria-label={formatLongDay(day, locale)}
          className="absolute inset-0 cursor-pointer"
          onClick={() => {
            setSelected(day)
            if (window.matchMedia('(min-width: 768px)').matches) setDayOpen(day)
          }}
          type="button"
        />
        <span className="pointer-events-none flex items-center justify-between gap-1">
          <span
            className={cn(
              'grid size-7 place-items-center rounded-full text-xs font-bold',
              off && 'text-destructive-foreground',
              isToday && 'bg-primary text-primary-foreground',
            )}
          >
            {digits(d)}
          </span>
          {holiday && (
            <span
              className="hidden truncate text-[0.65rem] text-destructive-foreground md:block"
              title={holiday.join('، ')}
            >
              {holiday[0]}
            </span>
          )}
        </span>
        <div className="relative hidden flex-col gap-1 md:flex">
          {entries.slice(0, CELL_ROWS).map((entry) => chip(entry))}
          {entries.length > CELL_ROWS && (
            <button
              className="h-6 cursor-pointer rounded-md text-xs font-semibold text-muted-foreground hover:bg-muted"
              onClick={() => setDayOpen(day)}
              type="button"
            >
              {t('calendar.more', { n: digits(entries.length - CELL_ROWS) })}
            </button>
          )}
        </div>
        {entries.length > 0 && (
          <span aria-hidden className="pointer-events-none flex justify-center gap-0.5 md:hidden">
            {entries.slice(0, 3).map((entry) => (
              <span className="size-1.5 rounded-full bg-primary" key={entry.key} />
            ))}
          </span>
        )}
      </DayCell>
    )
  }

  // The same schedule list as «My calendar»: a row per day, each card as a dot, its time and title.
  const upcoming = () => {
    const toItem = (entry: Entry): CalItem | null => {
      if (entry.kind === 'task')
        return {
          color: overdue(entry.task) ? '#ef4444' : STATUS_COLOR[entry.task.status],
          done: done(entry.task),
          key: entry.key,
          kind: 'task',
          onOpen: () => setOpenTask(entry.task.id),
          start: entry.task.dueDate!,
          title: entry.task.title,
        }
      if (entry.kind === 'planned')
        return {
          key: entry.key,
          kind: 'task',
          planned: true,
          start: entry.planned.at,
          title: entry.planned.title,
        }
      if (entry.kind === 'reminder')
        return {
          allDay: entry.reminder.allDay,
          end: entry.reminder.end,
          key: entry.key,
          kind: 'reminder',
          onOpen: () => setOpenReminder(entry.reminder),
          start: entry.reminder.start,
          title: entry.reminder.title,
        }
      return null
    }
    const seen = new Set<string>()
    const items: CalItem[] = []
    const add = (entry: Entry) => {
      const item = seen.has(entry.key) ? null : toItem(entry)
      if (!item) return
      seen.add(entry.key)
      items.push(item)
    }
    for (const task of shown.filter(overdue)) add({ key: `t${task.id}`, kind: 'task', task })
    for (let i = 0; i < AHEAD_DAYS; i++) entriesOf(shiftDays(today, i)).forEach(add)
    const lateKeys = new Set(shown.filter(overdue).map((task) => `t${task.id}`))
    return (
      <ScheduleList
        empty={
          <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            {t('calendar.upcoming.empty')}
          </p>
        }
        from={today}
        items={items}
        keep={(item) => lateKeys.has(item.key)}
        now={now}
      />
    )
  }

  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight
  const iconButton =
    'grid size-9 cursor-pointer place-items-center rounded-xl border bg-card hover:bg-muted'
  const weekdays = locale === 'fa' ? FA_DAYS : EN_DAYS

  const fold = useFilterFold()
  const filtered = Boolean(assignee.length || label.length || stage.length)
  const pills = (
    <>
          <MultiFilter
            allIcon={<Users aria-hidden className="size-4 text-muted-foreground" />}
            allLabel={t('ptasks.assignee.all')}
            label={t('ptasks.assignee')}
            onChange={setAssignee}
            options={members.map((m) => ({ label: m.display, value: String(m.id) }))}
            value={assignee}
          />
          <MultiFilter
            allIcon={<Tag aria-hidden className="size-4 text-muted-foreground" />}
            allLabel={t('ptasks.label.all')}
            label={t('ptasks.label')}
            onChange={setLabel}
            options={labels.map((l) => ({
              icon: <Tag aria-hidden className="size-4" style={{ color: l.color }} />,
              label: l.name,
              value: String(l.id),
            }))}
            value={label}
          />
          <MultiFilter
            allIcon={<CircleDot aria-hidden className="size-4 text-muted-foreground" />}
            allLabel={t('ptasks.stage.all')}
            label={t('ptasks.stage')}
            onChange={setStage}
            options={STATUSES.map((s) => ({
              icon: <CircleDot aria-hidden className="size-4" style={{ color: STATUS_COLOR[s] }} />,
              label: t(STATUS_LABEL[s]),
              value: s,
            }))}
            value={stage}
          />
    </>
  )
  return (
    <DndContext
      id="project-calendar"
      onDragCancel={() => setDragging(null)}
      onDragEnd={drop}
      onDragStart={({ active }) => setDragging(active.data.current!.task as ProjectTask)}
      sensors={sensors}
    >
      <section aria-label={t('project.tab.calendar')} className="tb-rise flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 max-sm:gap-y-6">
          {view === 'month' && (
            <>
              {/* Phones: the month and its arrows on their own full-width row, first (as on My calendar). */}
              <div className="flex items-center gap-2 max-sm:order-first max-sm:w-full">
                <button
                  aria-label={t('calendar.prev')}
                  className={iconButton}
                  data-shortcut="prev"
                  onClick={() => step(-1)}
                  type="button"
                >
                  <Prev aria-hidden className="size-4" />
                </button>
                <h2 className="text-base max-sm:min-w-0 max-sm:flex-1 max-sm:text-lg sm:min-w-44">
                  <DateJump className="w-full" day={selected} now={now} onPick={setSelected} />
                </h2>
                <button
                  aria-label={t('calendar.next')}
                  className={iconButton}
                  data-shortcut="next"
                  onClick={() => step(1)}
                  type="button"
                >
                  <Next aria-hidden className="size-4" />
                </button>
              </div>
              <Button
                className="h-9 rounded-xl max-sm:w-[calc((100%-3.8rem)/3)] max-sm:min-w-0 max-sm:flex-none"
                data-shortcut="today"
                onClick={goToday}
                type="button"
                variant="outline"
              >
                {t('gantt.today')}
              </Button>
            </>
          )}
          <ViewSwitch onChange={setView} value={view} />
          {/* The keyboard's way to add to the picked day (see `Shortcuts`). */}
          {canEdit && (
            <button
              aria-hidden
              className="sr-only"
              data-shortcut="new"
              onClick={() => setDayOpen(selected)}
              tabIndex={-1}
              type="button"
            />
          )}
          <span className="grow max-sm:hidden" />
          {/* Phones fold the filters behind one button, under the row. */}
          <span className="sm:hidden">{fold.toggle(filtered)}</span>
          <div className="contents max-sm:hidden">{pills}</div>
        </div>
        {fold.below(pills, filtered, () => {
          setAssignee([])
          setLabel([])
          setStage([])
        })}

        {view === 'upcoming' ? (
          upcoming()
        ) : (
          <div className="flex flex-col gap-3 xl:flex-row xl:items-start">
            <div className="min-w-0 flex-1 overflow-hidden rounded-2xl border bg-card">
              <div className="grid grid-cols-7 border-b text-center text-xs font-bold text-muted-foreground">
                {weekdays.map((name) => (
                  <span className="py-2" key={name}>
                    {name}
                  </span>
                ))}
              </div>
              {/* The outer border draws the last column's and row's lines. */}
              <div
                className="tb-cells -me-px -mb-px grid grid-cols-7"
                key={`${month.y}-${month.m}`}
              >
                {monthGrid(month.y, month.m, locale).map(cell)}
              </div>
            </div>
            {/* Phones list the picked day right under the grid. */}
            <section className="rounded-2xl border bg-card p-3 md:hidden">
              <h3 className="mb-2 text-sm font-bold">{formatLongDay(selected, locale)}</h3>
              {dayList(selected)}
            </section>
            {unscheduled.length > 0 && (
              <SidePanel at="xl" id="unscheduled" title={t('gantt.noDue')}>
                {canEdit && (
                  <p className="text-xs text-muted-foreground">{t('calendar.unscheduled.hint')}</p>
                )}
                <div className="flex max-h-[34rem] flex-col gap-1.5 overflow-y-auto">
                  {unscheduled.map((task) => chip({ key: `t${task.id}`, kind: 'task', task }))}
                </div>
              </SidePanel>
            )}
          </div>
        )}
      </section>

      <DragOverlay dropAnimation={null}>
        {dragging && (
          <span className="block truncate rounded-md border bg-card px-2 py-1 text-xs font-semibold shadow-lg">
            {dragging.title}
          </span>
        )}
      </DragOverlay>

      {dayOpen && (
        <Dialog onOpenChange={(open) => !open && setDayOpen(null)} open>
          <DialogContent aria-describedby={undefined} className="rounded-3xl sm:max-w-md" dir={dir}>
            <DialogHeader>
              <DialogTitle className="text-start">{formatLongDay(dayOpen, locale)}</DialogTitle>
            </DialogHeader>
            {dayList(dayOpen)}
          </DialogContent>
        </Dialog>
      )}
      {openTask !== null && <CardLauncher onClose={() => setOpenTask(null)} taskId={openTask} />}
      {adding?.what === 'task' && (
        <CardDialog
          canEdit={canEdit}
          initialDue={dueOn(adding.day, null)}
          isAdmin={isAdmin}
          labels={labels}
          meId={meId}
          members={members}
          onOpenChange={(open) => !open && setAdding(null)}
          projectId={projectId}
          status="todo"
        />
      )}
      {openReminder && (
        // Only app-wide entries (holidays) are drawn here, and they are read-only.
        <ReminderDialog
          canDelete={false}
          canEdit={false}
          initialStart={openReminder.start}
          key={openReminder.id}
          onClose={() => setOpenReminder(null)}
          reminder={openReminder}
        />
      )}
    </DndContext>
  )
}

const DayCell: React.FC<{ children: React.ReactNode; className: string; day: Date }> = ({
  children,
  className,
  day,
}) => {
  const { isOver, setNodeRef } = useDroppable({ data: { time: day.getTime() }, id: dayKey(day) })
  return (
    <div className={cn(className, isOver && 'bg-primary/10')} ref={setNodeRef}>
      {children}
    </div>
  )
}

const TaskChip: React.FC<{
  className: string
  color: string
  draggable: boolean
  onOpen: () => void
  task: ProjectTask
}> = ({ className, color, draggable, onOpen, task }) => {
  const { dir } = useI18n()
  // A card shows in several lists at once (month, day dialog), so each chip has its own id.
  const id = React.useId()
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    data: { task },
    disabled: !draggable,
    id,
  })
  return (
    <button
      {...attributes}
      {...listeners}
      aria-disabled={undefined}
      className={cn(
        className,
        draggable ? 'cursor-grab' : 'cursor-pointer',
        isDragging && 'opacity-40',
      )}
      onClick={onOpen}
      ref={setNodeRef}
      style={{ borderInlineStartColor: color }}
      title={task.title}
      type="button"
    >
      <span className="truncate" dir={dir}>
        {task.title}
      </span>
    </button>
  )
}
