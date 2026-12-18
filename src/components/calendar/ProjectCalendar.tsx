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
  Cake,
  CalendarCheck,
  CircleDot,
  PanelLeft,
  Plus,
  SlidersHorizontal,
  Tag,
  Users,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { useBoolPref } from '@/components/board/boardPrefs'
import { CardDialog } from '@/components/board/CardDialog'
import { CardLauncher } from '@/components/board/CardLauncher'
import { startOfDay, ymd } from '@/components/board/DuePicker'
import { MultiFilter } from '@/components/board/MultiFilter'
import type { ProjectTask, ProjectTaskData } from '@/components/board/ProjectTasks'
import { STATUS_COLOR, STATUS_LABEL, STATUSES } from '@/components/board/status'
import { useFilterFold } from '@/components/ui/filter-bar'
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
import type { PlannedRow } from '@/lib/series'
import { useI18n } from '@/providers/I18n'
import { cn } from '@/utilities/cn'

import { ScheduleList } from './CalendarRange'
import { type CalItem, CalChip, MonthView, ViewSwitch } from './CalendarViews'
import { dateOf } from './DateJump'
import { MiniMonth } from './MiniMonth'
import type { ReminderItem } from './ReminderDialog'

export type CalendarProps = ProjectTaskData & {
  birthdays: Birthday[]
  canEdit: boolean
  reminders: ReminderItem[]
  isAdmin: boolean
  /** Repeating tasks' next occurrences, not created yet. */
  planned?: PlannedRow[]
  projectId: number
  projectName: string
  /** The project's colour, worn by its cards as on «My calendar». */
}

/** How far ahead the "upcoming" list looks. */
const AHEAD_DAYS = 30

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
  projectName,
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
  const [assignee, setAssignee] = useState<string[]>([])
  const [label, setLabel] = useState<string[]>([])
  const [stage, setStage] = useState<string[]>([])
  const [openTask, setOpenTask] = useState<null | number>(null)
  /** The day a new task is being added to. */
  const [adding, setAdding] = useState<Date | null>(null)
  const [dragging, setDragging] = useState<null | ProjectTask>(null)
  const [collapsed, setCollapsed] = useBoolPref('taskban:calendar-panel:unscheduled', false)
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

  /** A card as «My calendar» draws it: the primary colour, red once overdue. */
  const itemOf = (task: ProjectTask): CalItem => ({
    color: overdue(task) ? 'var(--destructive)' : 'var(--primary)',
    done: done(task),
    key: `t${task.id}`,
    kind: 'task',
    onOpen: () => setOpenTask(task.id),
    start: task.dueDate ?? '',
    sub: projectName,
    title: task.title,
  })

  // Cards and coming occurrences; holidays apart, because they tint the day.
  const items: CalItem[] = [
    ...shown.filter((task) => task.dueDate).map(itemOf),
    ...(planned ?? [])
      // Filtered like cards: by who it will be assigned to.
      .filter(
        (p) =>
          (!assignee.length || p.assignees.some((id) => assignee.includes(String(id)))) &&
          (!stage.length || stage.includes('todo')),
      )
      .map((p): CalItem => ({
        color: 'var(--primary)',
        key: `p${p.seriesId}@${p.at}`,
        kind: 'task',
        planned: true,
        start: p.at,
        sub: projectName,
        title: p.title,
      })),
  ]
  const holidays = new Map<string, string[]>()
  for (const reminder of reminders)
    for (const day of eventDays(reminder.start, reminder.end)) {
      const key = dayKey(day)
      holidays.set(key, [...(holidays.get(key) ?? []), reminder.title])
    }
  // Birthdays repeat every year, so only the drawn month's are made.
  const birthdayItems = monthGrid(month.y, month.m, locale).flatMap((day) =>
    birthdays
      .filter((b) => isBirthday(day, b, locale))
      .map((b): CalItem => ({
        allDay: true,
        icon: Cake,
        key: `b${b.id}@${dayKey(day)}`,
        kind: 'reminder',
        start: day.toISOString(),
        title: t('calendar.birthday', { name: b.name }),
      })),
  )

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

  /** Cards in the grid and the side box can be dragged onto a day. */
  const wrapItem = (item: CalItem, chip: React.ReactNode) => {
    const task = item.planned ? undefined : shown.find((c) => `t${c.id}` === item.key)
    return task && canEdit ? <Drag task={task}>{chip}</Drag> : chip
  }

  // The same schedule list as «My calendar»: overdue cards, then what comes next.
  const upcoming = () => {
    const until = shiftDays(today, AHEAD_DAYS)
    const late = new Set(shown.filter(overdue).map((task) => `t${task.id}`))
    return (
      <ScheduleList
        empty={
          <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            {t('calendar.upcoming.empty')}
          </p>
        }
        from={today}
        items={items.filter((item) => late.has(item.key) || new Date(item.start) < until)}
        keep={(item) => late.has(item.key)}
        now={now}
      />
    )
  }

  const square =
    'grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border bg-card hover:bg-muted'
  const viewSwitch = <ViewSwitch onChange={setView} value={view} />
  // The toolbar is «My calendar»'s: panel, month and arrows, today, the views, the filters.
  const lead = (
    <button
      aria-expanded={!collapsed}
      aria-label={t(collapsed ? 'calendar.panel.show' : 'calendar.panel.hide')}
      className={cn(square, 'max-lg:hidden')}
      data-shortcut="panel"
      onClick={() => setCollapsed(!collapsed)}
      title={t('gantt.noDue')}
      type="button"
    >
      <PanelLeft aria-hidden className="size-4 rtl:-scale-x-100" />
    </button>
  )
  const filterButton = (
    <button
      aria-expanded={fold.bar.open}
      aria-label={t('ptasks.filters')}
      className={cn(
        square,
        'sm:hidden',
        (fold.bar.open || filtered) && 'bg-primary/10 text-primary',
      )}
      onClick={() => fold.bar.onOpenChange(!fold.bar.open)}
      type="button"
    >
      <SlidersHorizontal aria-hidden className="size-4" />
    </button>
  )
  const toolbar = <div className="contents max-sm:hidden">{pills}</div>
  const folded = fold.below(pills, filtered, () => {
    setAssignee([])
    setLabel([])
    setStage([])
  })

  return (
    <DndContext
      id="project-calendar"
      onDragCancel={() => setDragging(null)}
      onDragEnd={drop}
      onDragStart={({ active }) => setDragging(active.data.current!.task as ProjectTask)}
      sensors={sensors}
    >
      <section aria-label={t('project.tab.calendar')} className="tb-rise flex flex-col gap-3">
        {view === 'upcoming' ? (
          <>
            {/* Phones: the switch and filters stay under the project's tabs while the list scrolls. */}
            <div className="flex flex-col gap-3 max-sm:sticky max-sm:top-[var(--tabs-h,0px)] max-sm:z-20 max-sm:-mx-4 max-sm:bg-background max-sm:px-4 max-sm:py-2">
              <div className="flex flex-wrap items-center gap-2">
                {viewSwitch}
                {filterButton}
                <span className="grow" />
                {toolbar}
              </div>
              {folded}
            </div>
            {upcoming()}
          </>
        ) : (
          <MonthView
            below={folded}
            Cell={DayCell}
            controls={
              <>
                <button
                  aria-label={t('gantt.today')}
                  className={square}
                  data-shortcut="today"
                  onClick={() => setMonth(ymd(today, locale))}
                  title={t('gantt.today')}
                  type="button"
                >
                  <CalendarCheck aria-hidden className="size-4" />
                </button>
                {viewSwitch}
                {filterButton}
              </>
            }
            flat
            hideToday
            holidays={holidays}
            inset
            items={[...birthdayItems, ...items]}
            lead={lead}
            month={month}
            now={now}
            onDay={canEdit ? setAdding : undefined}
            onMonth={setMonth}
            side={(ctx) => (
              // Beside the grid on wide screens, under the day's list on phones.
              <aside
                className={cn(
                  'flex w-full shrink-0 flex-col gap-4 max-lg:order-last lg:w-64',
                  collapsed && 'lg:hidden',
                )}
              >
                {canEdit && (
                  <button
                    className="flex h-14 w-fit cursor-pointer items-center gap-3 rounded-2xl bg-primary/10 ps-4 pe-6 text-sm font-semibold text-primary shadow-sm transition-shadow hover:shadow-md max-lg:hidden"
                    onClick={() => setAdding(today)}
                    type="button"
                  >
                    <Plus aria-hidden className="size-6" />
                    {t('mycal.create')}
                  </button>
                )}
                <div className="max-lg:hidden">
                  <MiniMonth ctx={ctx} />
                </div>
                {unscheduled.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <h3 className="flex min-h-10 items-center gap-2 px-1 text-base font-semibold lg:text-sm">
                      {t('gantt.noDue')}
                      <span className="text-xs font-normal text-muted-foreground">
                        {t('calendar.day.count', {
                          n: localizeDigits(String(unscheduled.length), locale),
                        })}
                      </span>
                    </h3>
                    {canEdit && (
                      <p className="px-1 text-xs text-muted-foreground max-lg:hidden">
                        {t('calendar.unscheduled.hint')}
                      </p>
                    )}
                    <div className="flex max-h-[34rem] flex-col gap-2 overflow-y-auto">
                      {unscheduled.map((task) => {
                        const item = itemOf(task)
                        return (
                          <React.Fragment key={item.key}>
                            {wrapItem(item, <CalChip full item={item} />)}
                          </React.Fragment>
                        )
                      })}
                    </div>
                  </div>
                )}
              </aside>
            )}
            sideHidden={collapsed}
            toolbar={toolbar}
            wrapItem={wrapItem}
          />
        )}
        {/* The keyboard's way to add to the picked day (see `Shortcuts`). */}
        {canEdit && (
          <button
            aria-hidden
            className="sr-only"
            data-shortcut="new"
            onClick={() => setAdding(selected)}
            tabIndex={-1}
            type="button"
          />
        )}
      </section>

      <DragOverlay dropAnimation={null}>
        {dragging && (
          <span className="block truncate rounded-md border bg-card px-2 py-1 text-xs font-semibold shadow-lg">
            {dragging.title}
          </span>
        )}
      </DragOverlay>

      {openTask !== null && <CardLauncher onClose={() => setOpenTask(null)} taskId={openTask} />}
      {adding && (
        <CardDialog
          canEdit={canEdit}
          initialDue={dueOn(adding, null)}
          isAdmin={isAdmin}
          labels={labels}
          meId={meId}
          members={members}
          onOpenChange={(open) => !open && setAdding(null)}
          projectId={projectId}
          status="todo"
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

const Drag: React.FC<{ children: React.ReactNode; task: ProjectTask }> = ({ children, task }) => {
  // A card shows in several lists at once (grid, side box), so each has its own id.
  const id = React.useId()
  const { isDragging, listeners, setNodeRef } = useDraggable({ data: { task }, id })
  return (
    <div
      {...listeners}
      className={cn('min-w-0 shrink-0 *:cursor-grab', isDragging && 'opacity-40')}
      ref={setNodeRef}
    >
      {children}
    </div>
  )
}
