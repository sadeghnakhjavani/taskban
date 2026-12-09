import { APIError, type CollectionConfig, type Where } from 'payload'

import { isUser, isPanelUser, userId, relId } from '@/access/taskban/roles'
import {
  canWriteInProject,
  projectIdsWithRole,
  projectRole,
  projectScopedRead,
} from '@/access/taskban/projectAccess'
import { setCreatedBy } from '@/hooks/taskban/setCreatedBy'
import { logActivityAfterChange, logActivityAfterDelete } from '@/hooks/taskban/logActivity'
import { notifyMentions } from '@/hooks/taskban/notifyMentions'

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
      setCreatedBy('author'),
      async ({ context, data, operation, originalDoc, req }) => {
        // `moveTask` re-homes a moved card's comments: the project is read again from the card.
        if (operation === 'update' && originalDoc && !context?.moveProject) {
          data.task = originalDoc.task
          data.project = originalDoc.project
          return data
        }
        const project = await taskProject(req, data.task)
        if (project === null) throw new APIError('Task not found.', 400)
        data.project = project
        return data
      },
    ],
    afterChange: [notifyMentions, logActivityAfterChange('comment')],
    afterDelete: [logActivityAfterDelete('comment')],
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
    { name: 'body', type: 'textarea', required: true },
    { name: 'mentions', type: 'relationship', relationTo: 'users', hasMany: true },
  ],
}
