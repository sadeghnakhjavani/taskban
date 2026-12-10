import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
  type Where,
} from 'payload'

import { isUser, isPanelUser, relId, userId } from '@/access/taskban/roles'
import {
  canWriteInProject,
  NONE,
  projectIdsWithRole,
  projectRole,
} from '@/access/taskban/projectAccess'
import { keepAllowed, projectPeopleIds } from '@/access/taskban/projectPeople'
import { setCreatedBy } from '@/hooks/taskban/setCreatedBy'
import { cleanExceptions, ruleEnd, validateRecurrence } from '@/lib/recurrence'

const ids = (list: unknown) =>
  ((Array.isArray(list) ? list : []) as unknown[]).map(relId).filter((id) => id !== null).map(String)

/**
 * In-app `reminder` notification for each person newly mentioned (never the author). Delivery at
 * the reminder's time (push) comes later and reads the same `mentions`.
 */
const notifyMentioned: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  if (!doc.project) return doc
  const author = String(relId(doc.createdBy) ?? userId(req.user))
  const before = new Set(operation === 'update' ? ids(previousDoc?.mentions) : [])
  for (const recipient of ids(doc.mentions)) {
    if (recipient === author || before.has(recipient)) continue
    await req.payload.create({
      collection: 'notifications',
      data: {
        recipient: Number(recipient),
        type: 'reminder',
        data: { by: Number(author), projectId: relId(doc.project), reminderId: doc.id, start: doc.start },
      },
      overrideAccess: true,
      depth: 0,
      req,
    })
  }
  return doc
}

const movedProject = (data: { project?: unknown }, originalDoc?: { id?: unknown; project?: unknown }) =>
  Boolean(originalDoc?.id) &&
  data.project !== undefined &&
  String(relId(data.project)) !== String(relId(originalDoc?.project))

/**
 * A repeat rule is checked and its last day stored (`repeatUntil`, null = never ends) so range
 * queries can find repeating reminders. Holidays never repeat: they are entered year by year.
 */
const checkRepeat: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const touched = data.recurrence !== undefined || data.start !== undefined || data.kind !== undefined
  if (!touched) return data
  const kind = data.kind ?? originalDoc?.kind
  let rule
  try {
    rule = kind === 'holiday' ? null : validateRecurrence(data.recurrence !== undefined ? data.recurrence : originalDoc?.recurrence)
  } catch (err) {
    throw new APIError((err as Error).message, 400)
  }
  const start = data.start ?? originalDoc?.start
  data.recurrence = rule
  data.repeats = Boolean(rule)
  data.repeatUntil = rule && start ? (ruleEnd(rule, start)?.toISOString() ?? null) : null
  if (data.exceptions !== undefined || !rule) data.exceptions = rule ? cleanExceptions(data.exceptions) : null
  return data
}

/** Moving to another project: the creator or an admin of the old one, into a project they work in. */
const checkMove: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (!movedProject(data, originalDoc) || isPanelUser(req.user)) return data
  const from = relId(originalDoc?.project)
  const to = relId(data.project)
  const own = String(relId(originalDoc?.createdBy)) === String(userId(req.user))
  if (
    from === null ||
    to === null ||
    !(own || (await projectRole(req, from)) === 'admin') ||
    !canWriteInProject(await projectRole(req, to))
  )
    throw new APIError('You may not move this reminder.', 403)
  return data
}

/**
 * Project reminders («یادآوری»): a dated note on the project's calendar that can mention people.
 * Empty `project` = app-wide holiday, managed from the panel. Task due dates and member birthdays
 * are derived, not stored here.
 */
export const ProjectReminders: CollectionConfig = {
  slug: 'project-reminders',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'start', 'kind', 'project'] },
  defaultSort: 'start',
  access: {
    read: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await projectIdsWithRole(req)
      const or: Where[] = [{ project: { exists: false } }]
      if (ids.length) or.push({ project: { in: ids } })
      return { or }
    },
    create: async ({ req, data }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      if (!data) return true
      if (!data.project) return false
      return canWriteInProject(await projectRole(req, data.project))
    },
    update: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      if (!userId(req.user)) return false
      const ids = await projectIdsWithRole(req)
      return ids.length ? { project: { in: ids } } : NONE
    },
    // Every member edits reminders; deleting is for the creator and project admins.
    delete: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      if (!uid) return false
      const ids = await projectIdsWithRole(req)
      if (!ids.length) return NONE
      const or: Where[] = [{ and: [{ project: { in: ids } }, { createdBy: { equals: uid } }] }]
      const admin = await projectIdsWithRole(req, ['admin'])
      if (admin.length) or.push({ project: { in: admin } })
      return { or }
    },
  },
  hooks: {
    beforeChange: [
      checkMove,
      checkRepeat,
      setCreatedBy('createdBy'),
      // Mentions keep only the project's people.
      async ({ data, originalDoc, req }) => {
        if (data.mentions !== undefined || movedProject(data, originalDoc)) {
          const project = data.project ?? originalDoc?.project
          const list = data.mentions ?? originalDoc?.mentions
          data.mentions = project ? keepAllowed(list, await projectPeopleIds(req, project)) : []
        }
        return data
      },
    ],
    afterChange: [notifyMentioned],
  },
  fields: [
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'title', type: 'text', required: true },
    { name: 'description', type: 'textarea' },
    {
      type: 'row',
      fields: [
        { name: 'start', type: 'date', required: true, index: true },
        { name: 'end', type: 'date' },
        { name: 'allDay', type: 'checkbox', defaultValue: false },
      ],
    },
    { name: 'mentions', type: 'relationship', relationTo: 'users', hasMany: true },
    // Repeat: the rule (src/lib/recurrence.ts) relative to `start`, the removed occurrences, and
    // derived values for queries.
    { name: 'recurrence', type: 'json' },
    { name: 'exceptions', type: 'json', admin: { hidden: true } },
    { name: 'repeats', type: 'checkbox', defaultValue: false, index: true, admin: { readOnly: true } },
    { name: 'repeatUntil', type: 'date', index: true, admin: { readOnly: true } },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'reminder',
      options: [
        { label: 'Reminder', value: 'reminder' },
        { label: 'Holiday', value: 'holiday' },
      ],
    },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', admin: { readOnly: true } },
  ],
}
