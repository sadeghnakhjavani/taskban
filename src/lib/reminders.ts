/** Project reminders as the calendars draw them: a repeating one becomes one item per occurrence. */
import { relId } from '@/access/taskban/roles'
import type { ReminderItem } from '@/components/calendar/ReminderDialog'
import { DAY, cleanExceptions, occurrences, parseRecurrence } from '@/lib/recurrence'
import type { ProjectReminder } from '@/payload-types'

/** How far back and ahead of now repeating reminders are drawn. */
export const REPEAT_BEHIND_DAYS = 370
export const REPEAT_AHEAD_DAYS = 400

/** A stored reminder as the dialog and calendars read it (its own start: the first occurrence). */
export const reminderItem = (doc: ProjectReminder): ReminderItem => ({
  allDay: Boolean(doc.allDay),
  createdBy: relId(doc.createdBy) as null | number,
  description: doc.description ?? null,
  end: doc.end ?? null,
  exceptions: cleanExceptions(doc.exceptions),
  holiday: doc.kind === 'holiday',
  id: doc.id,
  mentions: (doc.mentions ?? []).map((m) => Number(relId(m))),
  project: relId(doc.project) as null | number,
  recurrence: parseRecurrence(doc.recurrence),
  seriesStart: doc.start,
  start: doc.start,
  title: doc.title,
})

/**
 * Every occurrence of a reminder starting in [from, to) — just the reminder itself when it does not
 * repeat. Each keeps the reminder's length; `start` is the occurrence, `seriesStart` the first one.
 */
export const expandReminder = (item: ReminderItem, from: number, to: number): ReminderItem[] => {
  if (!item.recurrence) return [item]
  const length = item.end ? Date.parse(item.end) - Date.parse(item.seriesStart) : null
  return occurrences(item.recurrence, item.seriesStart, from - (length ?? 0), to, {
    exceptions: item.exceptions,
  }).map((at) => ({
    ...item,
    end: length === null ? null : new Date(at.getTime() + length).toISOString(),
    start: at.toISOString(),
  }))
}

/** The window around now the calendars expand repeating reminders over. */
export const repeatWindow = (now = Date.now()) => ({
  from: now - REPEAT_BEHIND_DAYS * DAY,
  to: now + REPEAT_AHEAD_DAYS * DAY,
})
