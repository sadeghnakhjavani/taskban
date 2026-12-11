import { APIError, type CollectionConfig, type Where } from 'payload'

import { canWriteInProject, projectRole } from '@/access/taskban/projectAccess'
import { isPanelUser, isUser, relId, userId } from '@/access/taskban/roles'
import { roleInWorkspace, workspaceIdsWithRole, workspaceRole } from '@/access/taskban/workspaceAccess'
import { setCreatedBy } from '@/hooks/taskban/setCreatedBy'
import { occurrenceFields, seriesAfterDelete } from '@/hooks/taskban/seriesHooks'

/** Meetings the user may see: their own, those they attend, and all of the workspaces they own. */
const mine = async (req: Parameters<typeof workspaceRole>[0]): Promise<boolean | Where> => {
  if (isPanelUser(req.user)) return true
  const uid = userId(req.user)
  if (!uid || !isUser(req.user)) return false
  const owned = await workspaceIdsWithRole(req, ['owner'])
  const or: Where[] = [{ createdBy: { equals: uid } }, { 'attendees.user': { equals: uid } }]
  if (owned.length) or.push({ workspace: { in: owned } })
  return { or }
}

/**
 * Workspace meetings («جلسات»): a time, a place, an agenda before and minutes after, the people
 * who attend (workspace people; outside guests by name only) and action items. With a project,
 * an action item can become a real task there (`task`). Seen and edited by its creator, its
 * attendees and the workspace owner; deleted by the creator or the owner.
 */
export const Meetings: CollectionConfig = {
  slug: 'meetings',
  admin: { group: 'TaskBan', useAsTitle: 'title', defaultColumns: ['title', 'start', 'workspace', 'project'] },
  // One record per occurrence of a series (the engine relies on it when runs overlap).
  indexes: [{ fields: ['series', 'occurrenceAt'], unique: true }],
  defaultSort: '-start',
  access: {
    read: ({ req }) => mine(req),
    create: async ({ req, data }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      if (!data) return true
      return (await workspaceRole(req, data.workspace)) !== null
    },
    update: ({ req }) => mine(req),
    delete: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      if (!uid) return false
      const owned = await workspaceIdsWithRole(req, ['owner'])
      const or: Where[] = [{ createdBy: { equals: uid } }]
      if (owned.length) or.push({ workspace: { in: owned } })
      return { or }
    },
  },
  hooks: {
    beforeChange: [
      setCreatedBy('createdBy'),
      async ({ data, operation, originalDoc, req }) => {
        const workspaceId = relId(data.workspace ?? originalDoc?.workspace)
        if (workspaceId === null) throw new APIError('A meeting needs a workspace.', 400)
        const ws = await req.payload.findByID({
          collection: 'workspaces',
          id: workspaceId,
          depth: 0,
          overrideAccess: true,
          select: { members: true, owner: true },
          req,
          disableErrors: true,
        })
        if (!ws) throw new APIError('Workspace not found.', 400)
        const inWorkspace = (id: unknown) => roleInWorkspace(ws, relId(id)) !== null

        // Moving to another workspace: the creator or the old workspace's owner, into one of theirs.
        // The old project and task links stay behind, as do people outside the new workspace.
        const from = relId(originalDoc?.workspace)
        const moved = operation === 'update' && from !== null && String(from) !== String(workspaceId)
        if (moved) {
          if (!isPanelUser(req.user)) {
            const uid = userId(req.user)
            const mayMove =
              String(relId(originalDoc.createdBy)) === String(uid) || (await workspaceRole(req, from)) === 'owner'
            if (!mayMove || !inWorkspace(uid)) throw new APIError('You may not move this meeting.', 403)
          }
          data.attendees ??= originalDoc.attendees
          data.actionItems = (
            (data.actionItems ?? originalDoc.actionItems ?? []) as Array<Record<string, unknown>>
          ).map((item) => ({ ...item, task: null }))
        }

        // A project of the same workspace, in which the user works.
        const projectChanged =
          data.project !== undefined && String(relId(data.project)) !== String(relId(originalDoc?.project))
        if (moved && !projectChanged) data.project = null
        if (projectChanged && relId(data.project) !== null) {
          const project = await req.payload.findByID({
            collection: 'projects',
            id: relId(data.project)!,
            depth: 0,
            overrideAccess: true,
            select: { workspace: true },
            req,
            disableErrors: true,
          })
          if (!project || String(relId(project.workspace)) !== String(workspaceId))
            throw new APIError('The project is not in this workspace.', 400)
          if (!isPanelUser(req.user) && !canWriteInProject(await projectRole(req, project.id)))
            throw new APIError('You do not work in this project.', 403)
        }

        // Attendees: workspace people, once each; the creator attends a new meeting.
        if (data.attendees !== undefined || operation === 'create') {
          const rows = (Array.isArray(data.attendees) ? data.attendees : []) as Array<{
            present?: boolean | null
            user?: unknown
          }>
          const seen = new Set<string>()
          const kept = rows.filter((row) => {
            const id = String(relId(row.user))
            if (!inWorkspace(row.user) || seen.has(id)) return false
            seen.add(id)
            return true
          })
          const me = userId(req.user)
          if (operation === 'create' && me && !seen.has(String(me))) kept.unshift({ present: false, user: me })
          data.attendees = kept.map((row) => ({ ...row, present: Boolean(row.present), user: Number(relId(row.user)) }))
        }

        // Action items: owners are workspace people; a linked task stays linked.
        if (Array.isArray(data.actionItems)) {
          data.actionItems = (data.actionItems as Array<Record<string, unknown>>)
            .filter((item) => typeof item.text === 'string' && item.text.trim())
            .map((item) => ({
              ...item,
              assignee: item.assignee && inWorkspace(item.assignee) ? relId(item.assignee) : null,
              done: Boolean(item.done),
              text: (item.text as string).trim().slice(0, 500),
            }))
        }
        if (Array.isArray(data.guests))
          data.guests = (data.guests as Array<{ name?: unknown }>)
            .filter((g) => typeof g.name === 'string' && g.name.trim())
            .map((g) => ({ ...g, name: (g.name as string).trim().slice(0, 80) }))

        if (data.end && data.start && Date.parse(data.end) < Date.parse(data.start)) data.end = null

        // Only the creator and the workspace owner move a meeting to the trash or back.
        if (operation === 'create') delete data.trashedAt
        else if (data.trashedAt !== undefined && originalDoc && !isPanelUser(req.user)) {
          const uid = userId(req.user)
          const may =
            String(relId(originalDoc.createdBy)) === String(uid) ||
            (await workspaceRole(req, originalDoc.workspace)) === 'owner'
          if (!may) data.trashedAt = originalDoc.trashedAt
        }
        return data
      },
    ],
    afterDelete: [seriesAfterDelete],
  },
  fields: [
    { name: 'workspace', type: 'relationship', relationTo: 'workspaces', required: true, index: true },
    { name: 'project', type: 'relationship', relationTo: 'projects', index: true },
    { name: 'title', type: 'text', required: true, maxLength: 200 },
    {
      type: 'row',
      fields: [
        { name: 'start', type: 'date', required: true, index: true },
        { name: 'end', type: 'date' },
      ],
    },
    /** A room, an address or an online meeting link. */
    { name: 'location', type: 'text', maxLength: 500 },
    { name: 'agenda', type: 'textarea', maxLength: 10000 },
    { name: 'minutes', type: 'textarea', maxLength: 50000 },
    {
      name: 'attendees',
      type: 'array',
      fields: [
        { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
        { name: 'present', type: 'checkbox', defaultValue: false },
      ],
    },
    { name: 'guests', type: 'array', fields: [{ name: 'name', type: 'text', required: true }] },
    {
      name: 'actionItems',
      type: 'array',
      fields: [
        { name: 'text', type: 'text', required: true },
        { name: 'assignee', type: 'relationship', relationTo: 'users' },
        { name: 'dueDate', type: 'date' },
        { name: 'done', type: 'checkbox', defaultValue: false },
        { name: 'task', type: 'relationship', relationTo: 'tasks' },
      ],
    },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', admin: { readOnly: true } },
    /** In the trash since (purged after `PERSONAL_TRASH_DAYS`); only the creator or the owner sets it. */
    { name: 'trashedAt', type: 'date', index: true },
    /**
     * The public, read-only link (`/m/<token>`); empty while not shared. Set only by
     * `setMeetingShare` (creator or workspace owner), never through the API.
     */
    {
      name: 'shareToken',
      type: 'text',
      unique: true,
      index: true,
      access: { create: () => false, update: () => false },
      admin: { readOnly: true },
    },
    // An occurrence of a repeating meeting (src/lib/series.ts), with its own minutes.
    ...occurrenceFields,
  ],
}
