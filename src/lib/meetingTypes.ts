/** Meeting shapes and helpers safe for the browser (no server imports). */

export type MeetingActionItem = {
  assignee: null | number
  done: boolean
  dueDate: null | string
  id?: null | string
  task: null | number
  text: string
}

/** A meeting as pages and the browser see it. */
export type MeetingRow = {
  actionItems: MeetingActionItem[]
  agenda: string
  attendees: { present: boolean; user: number }[]
  createdBy: null | number
  end: null | string
  guests: string[]
  id: number
  location: string
  minutes: string
  project: null | number
  /** The repeating meeting this is an occurrence of. */
  series: null | number
  start: string
  title: string
  /** In the trash since (30 days, then deleted for good). */
  trashedAt: null | string
  workspace: number
}

/** Where a meeting is in time. */
export const meetingPhase = (m: Pick<MeetingRow, 'end' | 'start'>, now: number) => {
  const start = Date.parse(m.start)
  const end = m.end ? Date.parse(m.end) : start + 60 * 60 * 1000
  return now < start ? 'upcoming' : now < end ? 'live' : 'done'
}
