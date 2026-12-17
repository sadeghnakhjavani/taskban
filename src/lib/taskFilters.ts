/**
 * The task list's filters and sort, kept in the page's address (never in the browser's storage):
 * a link can open the list already filtered, and a plain `/tasks` always starts fresh.
 */
export const STATUSES = ['open', 'done'] as const
export const DUES = ['all', 'overdue', 'today', 'tomorrow', 'week', 'attention', 'followup', 'none'] as const
const SORT_COLUMNS = ['title', 'project', 'stage', 'priority', 'due', 'assignees', 'checklist', 'updated', 'created']
export const DEFAULT_SORT: Sort = { desc: false, id: 'due' }

export type Sort = { desc: boolean; id: string }

/** Multi-choice filters hold every ticked value; empty means no filter. A card matches any. */
export type Filters = {
  /** Done cards waiting for a tick: the viewer's own, or anyone's. */
  approval: 'mine' | 'pending' | null
  assignee: string[]
  /** Only cards finished in the last N days (today included). */
  done: null | number
  /** `range` = the `range` field below, picked with the calendar button. */
  due: (typeof DUES)[number] | 'range'
  label: string[]
  priority: string[]
  project: string[]
  q: string
  range: { from: Date; to: Date } | null
  /** The column the table is sorted by (null: open cards first, nearest due date). */
  sort: null | Sort
  /** Board column (to do, doing, done). */
  stage: string[]
  status: (typeof STATUSES)[number][]
}

export const INITIAL: Filters = {
  approval: null,
  assignee: [],
  done: null,
  due: 'all',
  label: [],
  priority: [],
  project: [],
  q: '',
  range: null,
  sort: DEFAULT_SORT,
  stage: [],
  // Open cards first: done ones are a click away.
  status: ['open'],
}

const LISTS = ['assignee', 'label', 'priority', 'project', 'stage'] as const

type Query = { get: (key: string) => null | string; getAll: (key: string) => string[] }

/** `from`/`to` of a date filter as local days (`YYYY-MM-DD`); null unless both are real. */
const parseRange = (from: null | string, to: null | string) => {
  const day = (text: null | string) => {
    const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '') ?? []
    return y ? new Date(Number(y), Number(m) - 1, Number(d)) : null
  }
  const start = day(from)
  const end = day(to)
  return start && end ? { from: start, to: end } : null
}

export const parseTaskFilters = (query: Query): Filters => {
  const range = parseRange(query.get('from'), query.get('to'))
  const due = query.get('due')
  const status = query.get('status')
  const sort = query.get('sort')
  const column = sort?.replace(/^-/, '')
  const done = Number(query.get('done'))
  const approval = query.get('approval')
  return {
    ...INITIAL,
    ...Object.fromEntries(LISTS.map((key) => [key, query.getAll(key)])),
    approval: approval === 'mine' || approval === 'pending' ? approval : null,
    done: Number.isInteger(done) && done > 0 ? done : null,
    due: range ? 'range' : (DUES.find((d) => d === due) ?? 'all'),
    q: query.get('q') ?? '',
    range,
    sort:
      sort === 'none'
        ? null
        : column && SORT_COLUMNS.includes(column)
          ? { desc: sort!.startsWith('-'), id: column }
          : DEFAULT_SORT,
    status: status === 'all' ? [] : status === 'done' ? ['done'] : ['open'],
  }
}

/** The query string for a set of filters; whatever is at its default is left out. */
export const taskQuery = (filters: Partial<Filters>) => {
  const f = { ...INITIAL, ...filters }
  const query = new URLSearchParams()
  if (f.q) query.set('q', f.q)
  if (!f.status.length || f.status.length > 1) query.set('status', 'all')
  else if (f.status[0] === 'done') query.set('status', 'done')
  for (const key of LISTS) for (const value of f[key]) query.append(key, value)
  if (f.range) {
    query.set('from', dayText(f.range.from))
    query.set('to', dayText(f.range.to))
  } else if (f.due !== 'all') query.set('due', f.due)
  if (f.done) query.set('done', String(f.done))
  if (f.approval) query.set('approval', f.approval)
  if (!f.sort) query.set('sort', 'none')
  else if (f.sort.id !== DEFAULT_SORT.id || f.sort.desc) query.set('sort', `${f.sort.desc ? '-' : ''}${f.sort.id}`)
  return query.toString()
}

const dayText = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const tasksHref = (filters: Partial<Filters> = {}) => {
  const query = taskQuery(filters)
  return query ? `/tasks?${query}` : '/tasks'
}

/** Rewrites the address of the open page without a trip to the server (Next picks it up). */
export const replaceQuery = (query: string) =>
  window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname)
