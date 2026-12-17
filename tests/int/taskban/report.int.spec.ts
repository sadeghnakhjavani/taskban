import { describe, expect, it } from 'vitest'

import { asRange, buildReport, dayStart, type ReportTask } from '@/lib/report'

const now = Date.parse('2026-12-10T12:00:00Z')
const task = (id: number, data: Partial<ReportTask>): ReportTask => ({
  createdAt: '2026-12-09T08:00:00Z',
  id,
  project: 1,
  title: `t${id}`,
  updatedAt: '2026-12-09T08:00:00Z',
  ...data,
})

describe('radar report', () => {
  it('cuts days at Tehran midnight', () => {
    expect(new Date(dayStart(Date.parse('2026-12-09T21:00:00Z'))).toISOString()).toBe('2026-12-09T20:30:00.000Z')
    expect(asRange('90')).toBe(90)
    expect(asRange('5')).toBe(7)
  })

  it('counts open, overdue, finished and what waits for me', () => {
    const report = buildReport(
      [
        task(1, { assignees: [5], dueDate: '2026-12-01T00:00:00Z', priority: 'urgent' }),
        task(2, { completed: true, completedAt: '2026-12-10T08:00:00Z', approvers: [5], assignees: [5], status: 'done' }),
        task(3, { completed: true, completedAt: '2026-11-30T08:00:00Z', createdAt: '2026-11-29T08:00:00Z' }),
        task(4, { archived: true }),
      ],
      { days: 7, me: 5, now },
    )
    expect(report).toMatchObject({ awaiting: 1, created: 3, done: 1, donePrevious: 1, open: 1, overdue: 1 })
    expect(report.cycle).toBe(86_400_000)
    expect(report.bins).toHaveLength(7)
    // now is a Thursday: the week runs from Saturday, with Friday still to come.
    expect(new Date(report.bins[0]!.from).toISOString()).toBe('2026-12-04T20:30:00.000Z')
    expect(report.bins[5]).toMatchObject({ created: 0, done: 1 })
    expect(report.bins[4]).toMatchObject({ created: 3 })
    expect(report.bins[6]).toMatchObject({ created: 0, done: 0 })
    expect(report.loads[0]).toMatchObject({ done: 1, id: 5, open: 1, overdue: 1 })
    expect(report.priority.urgent).toBe(1)
  })

  it('narrows to my own work, and bins the year by Jalali month', () => {
    const tasks = [
      task(1, { createdBy: 5 }),
      task(2, { assignees: [9], completed: true, completedAt: '2026-12-10T08:00:00Z', completedBy: 9, status: 'done' }),
      task(3, { assignees: [5], completed: true, completedAt: '2026-11-01T08:00:00Z', completedBy: 5, createdAt: '2026-10-01T08:00:00Z' }),
    ]
    const mine = buildReport(tasks, { days: 7, me: 5, mine: true, now })
    expect(mine).toMatchObject({ done: 0, open: 0, totalCreated: 1, totalDone: 1 })
    expect(mine.lastDone).toMatchObject({ by: 5, title: 't3' })
    expect(mine.months).toHaveLength(12)
    // 10 December 2026 is 19 Azar: the month starts on 22 November; 1 November is in Aban.
    expect(new Date(mine.months.at(-1)!.from + 3.5 * 3_600_000).toISOString().slice(0, 10)).toBe('2026-11-22')
    expect(mine.months.at(-2)!.done).toBe(1)
  })

  it('uses weekly bars for the quarter, covering exactly the range', () => {
    const { bins } = buildReport([], { days: 90, me: 1, now })
    expect(bins).toHaveLength(13)
    expect(bins.at(-1)!.to - bins[0]!.from).toBe(90 * 86_400_000)
  })
})
