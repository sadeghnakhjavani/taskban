import { APIError, type CollectionConfig, type Where } from 'payload'

import { guardMediaRefs, mediaFields } from '@/access/taskban/mediaAccess'

import { isUser, isPanelUser, userId, relId, sameId } from '@/access/taskban/roles'
import {
  canWriteInProject,
  projectIdsWithRole,
  projectRole,
  projectScopedRead,
} from '@/access/taskban/projectAccess'
import { setCreatedBy } from '@/hooks/taskban/setCreatedBy'
import { logActivityAfterChange, logActivityAfterDelete } from '@/hooks/taskban/logActivity'
import { notifyMentions } from '@/hooks/taskban/notifyMentions'
import { dropUnusedMedia } from '@/hooks/taskban/dropUnusedMedia'

const idsOf = (list: unknown) =>
  ((Array.isArray(list) ? list : []) as unknown[])
    .map(relId)
    .filter((id): id is number | string => id !== null)

const taskProject = async (req: Parameters<typeof projectRole>[0], taskId: unknown) => {
  const id = relId(taskId)
  if (id === null) return null
  const task = await req.payload.findByID({
    collection: 'tasks',
    id,
    depth: 0,
    overrideAccess: true,
    select: { project: true },
    req,
    disableErrors: true,
  })
  return task ? relId(task.project) : null
}

export const Comments: CollectionConfig = {
  slug: 'comments',
  admin: { group: 'TaskBan', defaultColumns: ['task', 'author', 'createdAt'] },
  access: {
    read: projectScopedRead(),
    create: async ({ req, data }) => {
      if (isPanelUser(req.user)) return true
      if (!isUser(req.user)) return false
      if (!data) return true
      return canWriteInProject(await projectRole(req, await taskProject(req, data.task)))
    },
    update: ({ req }) => {
      const uid = userId(req.user)
      if (uid) return { author: { equals: uid } }
      return isPanelUser(req.user)
    },
    delete: async ({ req }) => {
      if (isPanelUser(req.user)) return true
      const uid = userId(req.user)
      if (!uid) return false
      const adminIds = await projectIdsWithRole(req, ['admin'])
      const or: Where[] = [{ author: { equals: uid } }]
      if (adminIds.length) or.push({ project: { in: adminIds } })
      return { or }
    },
  },
  hooks: {
    beforeChange: [
      guardMediaRefs([mediaFields.attachments]),
      setCreatedBy('author'),
      async ({ context, data, operation, originalDoc, req }) => {
        // `moveTask` re-homes a moved card's comments: the project is read again from the card.
        if (operation === 'update' && originalDoc && !context?.moveProject) {
          data.task = originalDoc.task
          data.project = originalDoc.project
          data.parent = originalDoc.parent ?? null
        } else {
          const project = await taskProject(req, data.task)
          if (project === null) throw new APIError('Task not found.', 400)
          data.project = project
        }
        if (operation === 'create' && relId(data.parent) !== null) {
          // A reply answers a comment on the same card.
          const parent = await req.payload.findByID({
            collection: 'comments',
            id: relId(data.parent)!,
            depth: 0,
            overrideAccess: true,
            select: { task: true },
            req,
            disableErrors: true,
          })
          if (!parent || !sameId(parent.task, relId(data.task)))
            throw new APIError('The replied comment is not on this task.', 400)
        }
        return data
      },
      // Text or files: an empty comment is refused. Mentions keep only the project's people.
      async ({ data, originalDoc, req }) => {
        const body = typeof data.body === 'string' ? data.body.trim() : (originalDoc?.body ?? '')
        const files = data.attachments !== undefined ? idsOf(data.attachments) : idsOf(originalDoc?.attachments)
        if (typeof data.body === 'string') data.body = body.slice(0, 5000)
        if (!body && !files.length) throw new APIError('A comment needs text or a file.', 400)

        if (data.mentions !== undefined) {
          const wanted = idsOf(data.mentions)
          if (!wanted.length) data.mentions = []
          else {
            const project = await req.payload.findByID({
              collection: 'projects',
              id: relId(data.project ?? originalDoc?.project)!,
              depth: 0,
              overrideAccess: true,
              select: { members: true, workspace: true },
              req,
              disableErrors: true,
            })
            const allowed = new Set((project?.members ?? []).map((m) => String(relId(m.user))))
            const workspace = relId(project?.workspace)
            if (workspace !== null) {
              const ws = await req.payload.findByID({
                collection: 'workspaces',
                id: workspace,
                depth: 0,
                overrideAccess: true,
                select: { owner: true },
                req,
                disableErrors: true,
              })
              if (ws) allowed.add(String(relId(ws.owner)))
            }
            data.mentions = [...new Set(wanted.map(String))].filter((id) => allowed.has(id)).map(Number)
          }
        }

        // File names, `{ [mediaId]: name }`, only for files still on the comment.
        if (data.attachmentNames !== undefined) {
          const attached = new Set(files.map(String))
          const names: Record<string, string> = {}
          const raw = data.attachmentNames
          if (raw && typeof raw === 'object' && !Array.isArray(raw))
            for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
              const name = typeof value === 'string' ? value.trim().slice(0, 120) : ''
              if (name && attached.has(id)) names[id] = name
            }
          data.attachmentNames = Object.keys(names).length ? names : null
        }
        return data
      },
    ],
    afterChange: [
      notifyMentions,
      // Files taken off a comment leave the media library once nothing else uses them.
      async ({ doc, operation, previousDoc, req }) => {
        if (operation !== 'update') return doc
        const now = new Set(idsOf(doc.attachments).map(String))
        const removed = idsOf(previousDoc?.attachments).filter((x) => !now.has(String(x)))
        if (removed.length) await dropUnusedMedia(req, removed)
        return doc
      },
      logActivityAfterChange('comment'),
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await dropUnusedMedia(req, idsOf(doc?.attachments))
        return doc
      },
      logActivityAfterDelete('comment'),
    ],
  },
  fields: [
    { name: 'task', type: 'relationship', relationTo: 'tasks', required: true, index: true },
    {
      name: 'project',
      type: 'relationship',
      relationTo: 'projects',
      index: true,
      admin: { readOnly: true, description: 'Copied from task for access filtering' },
    },
    { name: 'author', type: 'relationship', relationTo: 'users', admin: { readOnly: true } },
    // The comment this one replies to (same task; replies are shown indented under their parent).
    { name: 'parent', type: 'relationship', relationTo: 'comments', index: true },
    { name: 'body', type: 'textarea' },
    { name: 'mentions', type: 'relationship', relationTo: 'users', hasMany: true },
    { name: 'attachments', type: 'upload', relationTo: 'media', hasMany: true },
    { name: 'attachmentNames', type: 'json', admin: { hidden: true } },
  ],
}
