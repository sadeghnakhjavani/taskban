import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
  type Where,
} from 'payload'

import { isUser, isPanelUser, relId, userId } from '@/access/taskban/roles'
import { setCreatedBy } from '@/hooks/taskban/setCreatedBy'
import { cleanExceptions, ruleEnd, validateRecurrence } from '@/lib/recurrence'

const ids = (list: unknown) =>
  ((Array.isArray(list) ? list : []) as unknown[]).map(relId).filter((id) => id !== null).map(String)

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

/**
 * Personal reminders («یادآوری»): a dated note on the owner's own calendar, like a personal note —
 * only its creator sees and changes it; no project, no mentions. Holidays (`kind: 'holiday'`) are
 * the exception: app-wide, managed from the panel, readable by everyone. Reminders made in a
 * project before they became personal keep their `project` value and now belong to their creator.
 */
const own = (uid: number | string): Where => ({
  and: [{ kind: { equals: 'reminder' } }, { createdBy: { equals: uid } }],
})

export const ProjectReminders: CollectionConfig = {
  slug: 'project-reminders',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'start', 'kind', 'createdBy'] },
  defaultSort: 'start',
  access: {
    read: ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      if (!uid || !isUser(req.user)) return false
      const or: Where[] = [{ kind: { equals: 'holiday' } }, { createdBy: { equals: uid } }]
      return { or }
    },
    create: ({ req }) => isPanelUser(req.user) || isUser(req.user),
    update: ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      return uid ? own(uid) : false
    },
    delete: ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      return uid ? own(uid) : false
    },
  },
  hooks: {
    beforeChange: [
      checkRepeat,
      setCreatedBy('createdBy'),
      // People cannot make holidays, and a personal reminder has neither mentions nor a project.
      ({ data, operation, originalDoc, req }) => {
        if (!isPanelUser(req.user)) {
          data.kind = originalDoc?.kind ?? 'reminder'
          data.mentions = []
          // `originalDoc` is an empty object on create, so ask for the operation.
          if (operation === 'create') data.project = null
        }
        return data
      },
    ],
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
