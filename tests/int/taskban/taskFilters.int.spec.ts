import { describe, expect, it } from 'vitest'

import { INITIAL, parseTaskFilters, taskQuery, tasksHref } from '@/lib/taskFilters'

const parse = (text: string) => parseTaskFilters(new URLSearchParams(text))

describe('task filters in the address', () => {
  it('a plain address is the default list', () => {
    expect(parse('')).toEqual(INITIAL)
    expect(taskQuery(INITIAL)).toBe('')
    expect(tasksHref()).toBe('/tasks')
  })

  it('round-trips every filter', () => {
    const query =
      'q=a%2Cb&status=all&assignee=me&assignee=4&label=bug&priority=high&project=2&stage=done&from=2026-12-01&to=2026-12-09&done=30&approval=pending&sort=-updated'
    const filters = parse(query)
    expect(filters).toMatchObject({ assignee: ['me', '4'], done: 30, due: 'range', status: [] })
    expect(parse(taskQuery(filters))).toEqual(filters)
  })

  it('ignores junk', () => {
    expect(parse('due=soon&done=-1&approval=x&sort=password&status=zzz')).toEqual(INITIAL)
  })
})
