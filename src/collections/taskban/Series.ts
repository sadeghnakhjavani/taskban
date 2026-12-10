import { APIError, type CollectionConfig, type Endpoint, type Where } from 'payload'

import { isPanelUser, isUser, userId } from '@/access/taskban/roles'
import { projectIdsWithRole } from '@/access/taskban/projectAccess'
import { workspaceIdsWithRole } from '@/access/taskban/workspaceAccess'
import { ensureDueSeries } from '@/lib/series'

/**
 * POST /api/series/tick — for a scheduler: `Authorization: Bearer $CRON_SECRET` (or a panel user).
 * Creates every due occurrence; the app also does this lazily when its pages load.
 */
const tick: Endpoint = {
  path: '/tick',
  method: 'post',
  handler: async (req) => {
    const secret = process.env.CRON_SECRET
    const auth = req.headers.get('authorization')
    if (!isPanelUser(req.user) && !(secret && auth === `Bearer ${secret}`)) throw new APIError('Unauthorized', 401)
    return Response.json({ created: await ensureDueSeries(req.payload, { force: true }) })
  },
}

/**
 * A repeating task or meeting: the rule, a template, and the bookkeeping of the engine
 * (`src/lib/series.ts`). Every occurrence is a real task or meeting pointing back here (`series`,
 * `occurrenceAt`), so boards, approval, minutes and links work unchanged.
 *
 * Written only by the server (`seriesActions`, the engine and the occurrences' hooks), which check
 * who may change a series: its creator or a project admin (tasks), its creator or the workspace
 * owner (meetings).
 */
export const Series: CollectionConfig = {
  slug: 'series',
  admin: { group: 'TaskBan', useAsTitle: 'kind', defaultColumns: ['kind', 'project', 'workspace', 'active', 'nextAt'] },
  endpoints: [tick],
  access: {
    // Task series: the project's people; meeting series: its creator, attendees and the owner.
    read: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      const uid = userId(req.user)
      const projects = await projectIdsWithRole(req)
      const owned = await workspaceIdsWithRole(req, ['owner'])
      const meeting: Where[] = [{ createdBy: { equals: uid } }, { people: { in: [uid] } }]
      if (owned.length) meeting.push({ workspace: { in: owned } })
      const or: Where[] = [{ and: [{ kind: { equals: 'meeting' } }, { or: meeting }] }]
      if (projects.length) or.push({ and: [{ kind: { equals: 'task' } }, { project: { in: projects } }] })
      return { or }
    },
    create: ({ req }) => isPanelUser(req.user),
    update: ({ req }) => isPanelUser(req.user),
    delete: ({ req }) => isPanelUser(req.user),
  },
  fields: [
    {
      name: 'kind',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'Task', value: 'task' },
        { label: 'Meeting', value: 'meeting' },
      ],
    },
    { name: 'workspace', type: 'relationship', relationTo: 'workspaces', required: true, index: true },
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    /** What each new occurrence copies (see `TaskTemplate` / `MeetingTemplate` in the engine). */
    { name: 'template', type: 'json', required: true },
    /** Meeting attendees, for read access. */
    { name: 'people', type: 'relationship', relationTo: 'users', hasMany: true, admin: { readOnly: true } },
    { name: 'recurrence', type: 'json', required: true },
    /** The first occurrence: a task's due date, a meeting's start. */
    { name: 'anchor', type: 'date', required: true },
    /** Tasks: minutes from start to due (null: no start of its own). */
    { name: 'startOffsetMin', type: 'number' },
    { name: 'exceptions', type: 'json' },
    { name: 'active', type: 'checkbox', defaultValue: true, index: true },
    /** When the engine should look again (the latest occurrence's due or start); null when done. */
    { name: 'nextAt', type: 'date', index: true },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', required: true },
  ],
}
