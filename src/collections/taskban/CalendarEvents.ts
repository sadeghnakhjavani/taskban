import type { CollectionConfig, Where } from 'payload'

import { isUser, isOrgAdmin, userId } from '@/access/taskban/roles'
import {
  canWriteInProject,
  NONE,
  projectIdsWithRole,
  projectRole,
} from '@/access/taskban/projectAccess'
import { immutable, setCreatedBy } from '@/hooks/taskban/setCreatedBy'

/**
 * Standalone calendar events. Empty `project` = organization-wide (e.g. Iranian holidays),
 * managed by org owner/admin. Task due dates and member birthdays are derived, not stored here.
 */
export const CalendarEvents: CollectionConfig = {
  slug: 'calendar-events',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'start', 'kind', 'project'] },
  defaultSort: 'start',
  access: {
    read: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      if (!isUser(req.user)) return false
      const ids = await projectIdsWithRole(req)
      const or: Where[] = [{ project: { exists: false } }]
      if (ids.length) or.push({ project: { in: ids } })
      return { or }
    },
    create: async ({ req, data }) => {
      if (isOrgAdmin(req.user)) return true
      if (!isUser(req.user)) return false
      if (!data) return true
      if (!data.project) return false
      return canWriteInProject(await projectRole(req, data.project))
    },
    update: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      if (!userId(req.user)) return false
      const ids = await projectIdsWithRole(req, ['admin', 'member'])
      return ids.length ? { project: { in: ids } } : NONE
    },
    delete: async ({ req }) => {
      if (isOrgAdmin(req.user)) return true
      if (!userId(req.user)) return false
      const ids = await projectIdsWithRole(req, ['admin', 'member'])
      return ids.length ? { project: { in: ids } } : NONE
    },
  },
  hooks: { beforeChange: [immutable('project'), setCreatedBy('createdBy')] },
  fields: [
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'title', type: 'text', required: true },
    {
      type: 'row',
      fields: [
        { name: 'start', type: 'date', required: true, index: true },
        { name: 'end', type: 'date' },
        { name: 'allDay', type: 'checkbox', defaultValue: false },
      ],
    },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'event',
      options: [
        { label: 'Event', value: 'event' },
        { label: 'Holiday', value: 'holiday' },
      ],
    },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', admin: { readOnly: true } },
  ],
}
