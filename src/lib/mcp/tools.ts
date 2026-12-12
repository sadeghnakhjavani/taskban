import type { Payload, PayloadRequest, Where } from 'payload'
import { z } from 'zod'

import { relId, sameId } from '@/access/taskban/roles'

import type { McpCaller } from './auth'
import { parseDrawing } from '@/lib/drawing'

import { drawingToPng } from './drawingImage'
import { lexicalToText, textToLexical } from './lexical'
import type { CallKind } from './limits'
import { can, type McpAction, type McpResource } from './permissions'

/** A failure the model should read (bad input, not found, not allowed). */
export class ToolError extends Error {}

type Doc = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export type ToolContext = {
  caller: McpCaller
  payload: Payload
  /** A Local API request as the owner: every read and write below goes through the app's access rules. */
  req: PayloadRequest
  scope: Scope
}

export type ToolDef = {
  action: McpAction
  description: string
  destructive?: boolean
  input: z.ZodRawShape
  kind: CallKind
  name: string
  /** Null: always available (context only). */
  resource: McpResource | null
  run: (args: Doc, ctx: ToolContext) => Promise<{ images?: { data: string; mimeType: string }[]; result: unknown; target?: string }>
  title: string
}

// ---------------------------------------------------------------- scope

type WorkspaceRow = { id: number; name: string; role: 'owner' | 'workspace_member' }
type ProjectRow = { archived: boolean; id: number; name: string; workspace: number }

/** The workspaces and projects this connection may touch: the owner's, narrowed by the connection. */
export const makeScope = (caller: McpCaller, req: PayloadRequest) => {
  let workspaces: Promise<WorkspaceRow[]> | undefined
  let projects: Promise<ProjectRow[]> | undefined
  const allowed = new Set((caller.connection.workspaces ?? []).map((w) => String(relId(w))))

  const scope = {
    workspaces: () =>
      (workspaces ??= req.payload
        .find({ collection: 'workspaces', depth: 0, overrideAccess: false, pagination: false, req, sort: 'name', select: { name: true, owner: true } })
        .then(({ docs }) =>
          docs
            .filter((w) => caller.connection.allWorkspaces || allowed.has(String(w.id)))
            .map((w) => ({
              id: w.id,
              name: w.name,
              role: sameId(w.owner, caller.user.id) ? ('owner' as const) : ('workspace_member' as const),
            })),
        )),
    projects: () =>
      (projects ??= scope.workspaces().then(async (ws) => {
        if (!ws.length) return []
        const { docs } = await req.payload.find({
          collection: 'projects',
          depth: 0,
          overrideAccess: false,
          pagination: false,
          req,
          select: { archived: true, name: true, workspace: true },
          sort: 'name',
          where: { and: [{ workspace: { in: ws.map((w) => w.id) } }, { trashedAt: { exists: false } }] },
        })
        return docs.map((p) => ({ archived: Boolean(p.archived), id: p.id, name: p.name, workspace: relId(p.workspace) as number }))
      })),
    workspace: async (id: unknown) => {
      const ws = (await scope.workspaces()).find((w) => sameId(w.id, id))
      if (!ws) throw new ToolError(`Workspace ${id} is not available to this connection.`)
      return ws
    },
    project: async (id: unknown) => {
      const project = (await scope.projects()).find((p) => sameId(p.id, id))
      if (!project) throw new ToolError(`Project ${id} is not available to this connection.`)
      return project
    },
  }
  return scope
}
export type Scope = ReturnType<typeof makeScope>

// ---------------------------------------------------------------- helpers

const id = z.number().int().positive()
const ids = z.array(id).max(50)
const dateString = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), 'An ISO 8601 date or date-time, e.g. 2026-12-20T09:00:00+03:30')
const limit = z.number().int().min(1).max(50).optional().describe('Page size, at most 50 (default 20).')
const page = z.number().int().min(1).optional()

const iso = (value: unknown) => (value ? new Date(value as string).toISOString() : null)
const person = (value: unknown) =>
  value && typeof value === 'object' ? { id: (value as Doc).id, name: (value as Doc).name ?? null } : { id: value }
const people = (list: unknown) => (Array.isArray(list) ? list.map(person) : [])
const defined = <T extends Doc>(data: T) =>
  Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) as Partial<T>

const asUser = (ctx: ToolContext) => ({ overrideAccess: false, req: ctx.req }) as const

/** One document read as the user, or a ToolError (no access looks the same as missing). */
const readOne = async (ctx: ToolContext, collection: string, docId: number, depth = 0): Promise<Doc> => {
  const doc = await ctx.payload
    .findByID({ collection: collection as 'tasks', depth, disableErrors: true, id: docId, ...asUser(ctx) })
    .catch(() => null)
  if (!doc) throw new ToolError(`${collection} ${docId} was not found or you cannot see it.`)
  return doc as Doc
}

const paged = (res: { docs: unknown[]; hasNextPage?: boolean; page?: number; totalDocs: number }, docs: unknown[]) => ({
  hasNextPage: Boolean(res.hasNextPage),
  items: docs,
  page: res.page ?? 1,
  total: res.totalDocs,
})

const POPULATE = { labels: { name: true }, projects: { name: true }, users: { name: true } } as const

// ---------------------------------------------------------------- projects

const projectOut = (p: Doc, ws?: string) => ({
  archived: Boolean(p.archived),
  color: p.color ?? null,
  description: p.description ?? null,
  id: p.id,
  name: p.name,
  progress: { done: p.progressDone ?? 0, total: p.progressTotal ?? 0 },
  workspace: { id: relId(p.workspace), name: ws },
})

const projectTools: ToolDef[] = [
  {
    action: 'read',
    description: 'List the projects you can see in the workspaces this connection may use.',
    input: { includeArchived: z.boolean().optional(), workspaceId: id.optional() },
    kind: 'read',
    name: 'list_projects',
    resource: 'projects',
    run: async (args, ctx) => {
      if (args.workspaceId) await ctx.scope.workspace(args.workspaceId)
      const ws = await ctx.scope.workspaces()
      const list = (await ctx.scope.projects()).filter(
        (p) => (!args.workspaceId || p.workspace === args.workspaceId) && (args.includeArchived || !p.archived),
      )
      if (!list.length) return { result: [] }
      const { docs } = await ctx.payload.find({
        collection: 'projects',
        depth: 0,
        pagination: false,
        sort: 'name',
        where: { id: { in: list.map((p) => p.id) } },
        ...asUser(ctx),
      })
      return { result: docs.map((p) => projectOut(p, ws.find((w) => sameId(w.id, p.workspace))?.name)) }
    },
    title: 'List projects',
  },
  {
    action: 'read',
    description: 'One project with its members (ids for assigning tasks) and its labels.',
    input: { id },
    kind: 'read',
    name: 'get_project',
    resource: 'projects',
    run: async (args, ctx) => {
      await ctx.scope.project(args.id)
      const p = await readOne(ctx, 'projects', args.id, 1)
      const labels = await ctx.payload.find({
        collection: 'labels',
        depth: 0,
        pagination: false,
        select: { color: true, name: true },
        where: { project: { equals: p.id } },
        ...asUser(ctx),
      })
      return {
        result: {
          ...projectOut(p),
          labels: labels.docs.map((l) => ({ color: l.color, id: l.id, name: l.name })),
          members: (p.members ?? []).map((m: Doc) => ({ ...person(m.user), role: m.role })),
        },
        target: `projects:${p.id}`,
      }
    },
    title: 'Get project',
  },
  {
    action: 'create',
    description: 'Create a project in a workspace you own (your plan limits apply).',
    input: {
      color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
      description: z.string().max(2000).optional(),
      name: z.string().min(1).max(120),
      workspaceId: id,
    },
    kind: 'write',
    name: 'create_project',
    resource: 'projects',
    run: async (args, ctx) => {
      await ctx.scope.workspace(args.workspaceId)
      const p = await ctx.payload.create({
        collection: 'projects',
        data: defined({ color: args.color, description: args.description, name: args.name, workspace: args.workspaceId }) as never,
        ...asUser(ctx),
      })
      return { result: projectOut(p), target: `projects:${p.id}` }
    },
    title: 'Create project',
  },
  {
    action: 'update',
    description: 'Rename, describe, recolor or archive a project (project admins only).',
    input: {
      archived: z.boolean().optional(),
      color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
      description: z.string().max(2000).optional(),
      id,
      name: z.string().min(1).max(120).optional(),
    },
    kind: 'write',
    name: 'update_project',
    resource: 'projects',
    run: async (args, ctx) => {
      await ctx.scope.project(args.id)
      const p = await ctx.payload.update({
        collection: 'projects',
        data: defined({ archived: args.archived, color: args.color, description: args.description, name: args.name }),
        id: args.id,
        ...asUser(ctx),
      })
      return { result: projectOut(p), target: `projects:${p.id}` }
    },
    title: 'Update project',
  },
  {
    action: 'delete',
    description:
      'Move a project to the trash (workspace owner only). The owner can restore it in the app for 30 days.',
    destructive: true,
    input: { id },
    kind: 'delete',
    name: 'trash_project',
    resource: 'projects',
    run: async (args, ctx) => {
      const project = await ctx.scope.project(args.id)
      const ws = await ctx.scope.workspace(project.workspace)
      if (ws.role !== 'owner') throw new ToolError('Only the workspace owner moves projects to the trash.')
      // As the app's own "delete project" action does (the trash fields are closed to plain updates).
      await ctx.payload.update({
        collection: 'projects',
        context: { trash: true },
        data: { trashedAt: new Date().toISOString(), trashedBy: ctx.caller.user.id },
        id: project.id,
        overrideAccess: true,
        req: ctx.req,
      })
      return { result: { id: project.id, trashed: true }, target: `projects:${project.id}` }
    },
    title: 'Trash project',
  },
]

// ---------------------------------------------------------------- tasks

const STATUS = z.enum(['todo', 'doing', 'done'])
const PRIORITY = z.enum(['urgent', 'high', 'medium', 'low'])

const taskOut = (t: Doc, full = false) => ({
  approved: Boolean(t.approved),
  archived: Boolean(t.archived),
  assignees: people(t.assignees),
  dueDate: iso(t.dueDate),
  id: t.id,
  priority: t.priority ?? null,
  project: person(t.project),
  startDate: iso(t.startDate),
  status: t.status,
  title: t.title,
  ...(full
    ? {
        approvals: people(t.approvals),
        approvers: people(t.approvers),
        checklists: (t.checklists ?? []).map((c: Doc) => ({
          items: (c.items ?? []).map((i: Doc) => ({ done: Boolean(i.done), text: i.text })),
          title: c.title,
        })),
        createdAt: iso(t.createdAt),
        dependsOn: (t.dependsOn ?? []).map(relId),
        description: lexicalToText(t.description),
        labels: (t.labels ?? []).map((l: unknown) => (typeof l === 'object' ? { id: (l as Doc).id, name: (l as Doc).name } : { id: l })),
        updatedAt: iso(t.updatedAt),
      }
    : {}),
})

const taskFields = {
  approverIds: ids.optional().describe('Who approves the task (project admin or task creator only). Defaults to the assignees.'),
  assigneeIds: ids.optional().describe('Project member ids (see get_project).'),
  description: z.string().max(20000).optional().describe('Plain text.'),
  dueDate: dateString.nullable().optional(),
  labelIds: ids.optional().describe('Label ids of the same project (see get_project).'),
  priority: PRIORITY.optional(),
  startDate: dateString.optional(),
  status: STATUS.optional().describe('done needs at least one assignee or approver.'),
}

const taskData = (args: Doc) =>
  defined({
    approvers: args.approverIds,
    assignees: args.assigneeIds,
    description: args.description === undefined ? undefined : textToLexical(args.description),
    dueDate: args.dueDate === undefined ? undefined : iso(args.dueDate),
    labels: args.labelIds,
    priority: args.priority,
    startDate: args.startDate === undefined ? undefined : iso(args.startDate),
    status: args.status,
    title: args.title,
  })

const taskTools: ToolDef[] = [
  {
    action: 'read',
    description:
      'Search tasks (cards) in the projects this connection may use. Archived tasks are left out unless asked.',
    input: {
      assignedToMe: z.boolean().optional(),
      dueAfter: dateString.optional(),
      dueBefore: dateString.optional(),
      includeArchived: z.boolean().optional(),
      limit,
      page,
      projectId: id.optional(),
      search: z.string().max(100).optional().describe('Words in the title.'),
      status: STATUS.optional(),
    },
    kind: 'read',
    name: 'list_tasks',
    resource: 'tasks',
    run: async (args, ctx) => {
      const projects = args.projectId ? [await ctx.scope.project(args.projectId)] : await ctx.scope.projects()
      if (!projects.length) return { result: paged({ docs: [], totalDocs: 0 }, []) }
      const and: Where[] = [{ project: { in: projects.map((p) => p.id) } }]
      if (!args.includeArchived) and.push({ archived: { not_equals: true } })
      if (args.status) and.push({ status: { equals: args.status } })
      if (args.assignedToMe) and.push({ assignees: { in: [ctx.caller.user.id] } })
      if (args.search) and.push({ title: { like: args.search } })
      if (args.dueBefore) and.push({ dueDate: { less_than_equal: iso(args.dueBefore) } })
      if (args.dueAfter) and.push({ dueDate: { greater_than_equal: iso(args.dueAfter) } })
      const res = await ctx.payload.find({
        collection: 'tasks',
        depth: 1,
        limit: args.limit ?? 20,
        page: args.page ?? 1,
        populate: POPULATE,
        select: { approved: true, archived: true, assignees: true, dueDate: true, priority: true, project: true, startDate: true, status: true, title: true },
        sort: '-updatedAt',
        where: { and },
        ...asUser(ctx),
      })
      return { result: paged(res, res.docs.map((t) => taskOut(t))) }
    },
    title: 'List tasks',
  },
  {
    action: 'read',
    description: 'One task with its description, checklists, labels, approvers and dependencies.',
    input: { id },
    kind: 'read',
    name: 'get_task',
    resource: 'tasks',
    run: async (args, ctx) => {
      const t = await ctx.payload
        .findByID({ collection: 'tasks', depth: 1, disableErrors: true, id: args.id, populate: POPULATE, ...asUser(ctx) })
        .catch(() => null)
      if (!t) throw new ToolError(`Task ${args.id} was not found or you cannot see it.`)
      await ctx.scope.project(relId(t.project))
      return { result: taskOut(t, true), target: `tasks:${t.id}` }
    },
    title: 'Get task',
  },
  {
    action: 'create',
    description: 'Create a task in a project. It goes to the top of its status column.',
    input: { ...taskFields, projectId: id, title: z.string().min(1).max(500) },
    kind: 'write',
    name: 'create_task',
    resource: 'tasks',
    run: async (args, ctx) => {
      await ctx.scope.project(args.projectId)
      const t = await ctx.payload.create({
        collection: 'tasks',
        data: { ...taskData(args), project: args.projectId } as never,
        ...asUser(ctx),
      })
      return { result: taskOut(t), target: `tasks:${t.id}` }
    },
    title: 'Create task',
  },
  {
    action: 'update',
    description: 'Change a task. Only the fields you pass change.',
    input: { ...taskFields, archived: z.boolean().optional(), id, title: z.string().min(1).max(500).optional() },
    kind: 'write',
    name: 'update_task',
    resource: 'tasks',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'tasks', args.id)
      await ctx.scope.project(relId(current.project))
      const t = await ctx.payload.update({
        collection: 'tasks',
        data: { ...taskData(args), ...defined({ archived: args.archived }) } as never,
        id: args.id,
        ...asUser(ctx),
      })
      return { result: taskOut(t), target: `tasks:${t.id}` }
    },
    title: 'Update task',
  },
  {
    action: 'update',
    description: 'Give or withdraw your own approval of a done task (you must be one of its approvers).',
    input: { approve: z.boolean(), id },
    kind: 'write',
    name: 'approve_task',
    resource: 'tasks',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'tasks', args.id)
      await ctx.scope.project(relId(current.project))
      const me = ctx.caller.user.id
      const approvals = (current.approvals ?? []).map(relId).filter((x: unknown) => !sameId(x, me))
      if (args.approve) approvals.push(me)
      const t = await ctx.payload.update({ collection: 'tasks', data: { approvals }, id: args.id, ...asUser(ctx) })
      return { result: taskOut(t), target: `tasks:${t.id}` }
    },
    title: 'Approve task',
  },
  {
    action: 'delete',
    description: 'Permanently delete a task and its files (its creator or a project admin). This cannot be undone.',
    destructive: true,
    input: { id },
    kind: 'delete',
    name: 'delete_task',
    resource: 'tasks',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'tasks', args.id)
      await ctx.scope.project(relId(current.project))
      await ctx.payload.delete({ collection: 'tasks', id: args.id, ...asUser(ctx) })
      return { result: { deleted: true, id: args.id }, target: `tasks:${args.id}` }
    },
    title: 'Delete task',
  },
]

// ---------------------------------------------------------------- comments

const commentOut = (c: Doc) => ({
  author: person(c.author),
  body: c.body ?? '',
  createdAt: iso(c.createdAt),
  id: c.id,
  mentions: people(c.mentions),
  parent: c.parent ? relId(c.parent) : null,
  task: relId(c.task),
})

const commentTools: ToolDef[] = [
  {
    action: 'read',
    description: 'The comments on a card (task), oldest first.',
    input: { limit, page, taskId: id },
    kind: 'read',
    name: 'list_comments',
    resource: 'comments',
    run: async (args, ctx) => {
      const task = await readOne(ctx, 'tasks', args.taskId)
      await ctx.scope.project(relId(task.project))
      const res = await ctx.payload.find({
        collection: 'comments',
        depth: 1,
        limit: args.limit ?? 20,
        page: args.page ?? 1,
        populate: POPULATE,
        sort: 'createdAt',
        where: { task: { equals: args.taskId } },
        ...asUser(ctx),
      })
      return { result: paged(res, res.docs.map(commentOut)) }
    },
    title: 'List comments',
  },
  {
    action: 'create',
    description: 'Comment on a card (task). Reply to a comment with parentId; mention project members by id.',
    input: {
      body: z.string().min(1).max(10000),
      mentionIds: ids.optional().describe('Project member ids to notify.'),
      parentId: id.optional(),
      taskId: id,
    },
    kind: 'write',
    name: 'create_comment',
    resource: 'comments',
    run: async (args, ctx) => {
      const task = await readOne(ctx, 'tasks', args.taskId)
      await ctx.scope.project(relId(task.project))
      const c = await ctx.payload.create({
        collection: 'comments',
        data: defined({ body: args.body, mentions: args.mentionIds, parent: args.parentId, task: args.taskId }) as never,
        depth: 1,
        populate: POPULATE,
        ...asUser(ctx),
      })
      return { result: commentOut(c), target: `comments:${c.id}` }
    },
    title: 'Create comment',
  },
  {
    action: 'update',
    description: 'Edit a comment (its author or a project admin, as in the app).',
    input: { body: z.string().min(1).max(10000), id },
    kind: 'write',
    name: 'update_comment',
    resource: 'comments',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'comments', args.id)
      await ctx.scope.project(relId(current.project))
      const c = await ctx.payload.update({
        collection: 'comments',
        data: { body: args.body } as never,
        depth: 1,
        id: args.id,
        populate: POPULATE,
        ...asUser(ctx),
      })
      return { result: commentOut(c), target: `comments:${c.id}` }
    },
    title: 'Update comment',
  },
  {
    action: 'delete',
    description: 'Permanently delete a comment (its author or a project admin).',
    destructive: true,
    input: { id },
    kind: 'delete',
    name: 'delete_comment',
    resource: 'comments',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'comments', args.id)
      await ctx.scope.project(relId(current.project))
      await ctx.payload.delete({ collection: 'comments', id: args.id, ...asUser(ctx) })
      return { result: { deleted: true, id: args.id }, target: `comments:${args.id}` }
    },
    title: 'Delete comment',
  },
]

// ---------------------------------------------------------------- labels

const labelOut = (l: Doc) => ({ color: l.color, id: l.id, name: l.name, project: relId(l.project) })
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i)

const labelTools: ToolDef[] = [
  {
    action: 'read',
    description: 'The labels of a project.',
    input: { projectId: id },
    kind: 'read',
    name: 'list_labels',
    resource: 'labels',
    run: async (args, ctx) => {
      await ctx.scope.project(args.projectId)
      const res = await ctx.payload.find({
        collection: 'labels',
        depth: 0,
        pagination: false,
        sort: 'name',
        where: { project: { equals: args.projectId } },
        ...asUser(ctx),
      })
      return { result: res.docs.map(labelOut) }
    },
    title: 'List labels',
  },
  {
    action: 'create',
    description: 'Create a label in a project (project admins).',
    input: { color: hexColor.optional(), name: z.string().min(1).max(40), projectId: id },
    kind: 'write',
    name: 'create_label',
    resource: 'labels',
    run: async (args, ctx) => {
      await ctx.scope.project(args.projectId)
      const l = await ctx.payload.create({
        collection: 'labels',
        data: defined({ color: args.color, name: args.name, project: args.projectId }) as never,
        ...asUser(ctx),
      })
      return { result: labelOut(l), target: `labels:${l.id}` }
    },
    title: 'Create label',
  },
  {
    action: 'update',
    description: 'Rename or recolor a label (project admins).',
    input: { color: hexColor.optional(), id, name: z.string().min(1).max(40).optional() },
    kind: 'write',
    name: 'update_label',
    resource: 'labels',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'labels', args.id)
      await ctx.scope.project(relId(current.project))
      const l = await ctx.payload.update({
        collection: 'labels',
        data: defined({ color: args.color, name: args.name }) as never,
        id: args.id,
        ...asUser(ctx),
      })
      return { result: labelOut(l), target: `labels:${l.id}` }
    },
    title: 'Update label',
  },
  {
    action: 'delete',
    description: 'Delete a label (project admins). Cards lose it.',
    destructive: true,
    input: { id },
    kind: 'delete',
    name: 'delete_label',
    resource: 'labels',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'labels', args.id)
      await ctx.scope.project(relId(current.project))
      await ctx.payload.delete({ collection: 'labels', id: args.id, ...asUser(ctx) })
      return { result: { deleted: true, id: args.id }, target: `labels:${args.id}` }
    },
    title: 'Delete label',
  },
]

// ---------------------------------------------------------------- project members

const MEMBER_ROLE = z.enum(['admin', 'project_member'])

/** Rewrites a project's member list as the user (project admins and the workspace owner may). */
const saveMembers = async (ctx: ToolContext, projectId: number, change: (rows: { role: string; user: number }[]) => { role: string; user: number }[]) => {
  await ctx.scope.project(projectId)
  const project = await readOne(ctx, 'projects', projectId)
  const rows = ((project.members ?? []) as Doc[]).map((m) => ({ role: m.role as string, user: relId(m.user) as number }))
  const p = await ctx.payload.update({
    collection: 'projects',
    data: { members: change(rows) } as never,
    depth: 1,
    id: projectId,
    populate: POPULATE,
    ...asUser(ctx),
  })
  return ((p.members ?? []) as Doc[]).map((m) => ({ role: m.role, user: person(m.user) }))
}

const memberTools: ToolDef[] = [
  {
    action: 'read',
    description: 'The people in a project with their project role.',
    input: { projectId: id },
    kind: 'read',
    name: 'list_project_members',
    resource: 'members',
    run: async (args, ctx) => {
      await ctx.scope.project(args.projectId)
      const p = await ctx.payload.findByID({ collection: 'projects', depth: 1, id: args.projectId, populate: POPULATE, ...asUser(ctx) })
      return { result: ((p.members ?? []) as Doc[]).map((m) => ({ role: m.role, user: person(m.user) })) }
    },
    title: 'List project members',
  },
  {
    action: 'create',
    description: 'Add a workspace member to a project (project admins and the workspace owner). Strangers are invited in the app by mobile number.',
    input: { projectId: id, role: MEMBER_ROLE.optional(), userId: id },
    kind: 'write',
    name: 'add_project_member',
    resource: 'members',
    run: async (args, ctx) => {
      const members = await saveMembers(ctx, args.projectId, (rows) => [
        ...rows.filter((r) => !sameId(r.user, args.userId)),
        { role: args.role ?? 'project_member', user: args.userId },
      ])
      return { result: members, target: `projects:${args.projectId}` }
    },
    title: 'Add project member',
  },
  {
    action: 'update',
    description: 'Change a project member\'s role.',
    input: { projectId: id, role: MEMBER_ROLE, userId: id },
    kind: 'write',
    name: 'set_project_member_role',
    resource: 'members',
    run: async (args, ctx) => {
      const members = await saveMembers(ctx, args.projectId, (rows) => {
        if (!rows.some((r) => sameId(r.user, args.userId))) throw new ToolError(`User ${args.userId} is not in project ${args.projectId}.`)
        return rows.map((r) => (sameId(r.user, args.userId) ? { ...r, role: args.role } : r))
      })
      return { result: members, target: `projects:${args.projectId}` }
    },
    title: 'Set project member role',
  },
  {
    action: 'delete',
    description: 'Remove a person from a project (they stay in the workspace).',
    destructive: true,
    input: { projectId: id, userId: id },
    kind: 'delete',
    name: 'remove_project_member',
    resource: 'members',
    run: async (args, ctx) => {
      const members = await saveMembers(ctx, args.projectId, (rows) => rows.filter((r) => !sameId(r.user, args.userId)))
      return { result: members, target: `projects:${args.projectId}` }
    },
    title: 'Remove project member',
  },
]

// ---------------------------------------------------------------- notes (personal)

const noteOut = (n: Doc, full = false) => ({
  archived: Boolean(n.archived),
  handwritten: Boolean(parseDrawing(n.drawing)),
  id: n.id,
  mine: undefined as boolean | undefined,
  pinned: Boolean(n.pinned),
  title: n.title ?? '',
  updatedAt: iso(n.updatedAt),
  ...(full || !n.isList ? { content: n.content ?? '' } : {}),
  ...(n.isList ? { checklist: (n.checklist ?? []).map((i: Doc) => ({ done: Boolean(i.done), text: i.text ?? '' })) } : {}),
  ...(full ? { reminderAt: iso(n.reminderAt) } : {}),
})

const checklistInput = z
  .array(z.object({ done: z.boolean().optional(), text: z.string().max(1000) }))
  .max(200)
  .optional()
  .describe('Makes the note a checklist; replaces the items.')

const noteTools: ToolDef[] = [
  {
    action: 'read',
    description: 'Your personal notes and the notes shared with you (not trashed).',
    input: { includeArchived: z.boolean().optional(), limit, page, search: z.string().max(100).optional() },
    kind: 'read',
    name: 'list_notes',
    resource: 'notes',
    run: async (args, ctx) => {
      const and: Where[] = [{ trashedAt: { exists: false } }]
      if (!args.includeArchived) and.push({ archived: { not_equals: true } })
      if (args.search) and.push({ or: [{ title: { like: args.search } }, { content: { like: args.search } }] })
      const res = await ctx.payload.find({
        collection: 'notes',
        depth: 0,
        limit: args.limit ?? 20,
        page: args.page ?? 1,
        sort: '-updatedAt',
        where: { and },
        ...asUser(ctx),
      })
      return {
        result: paged(
          res,
          res.docs.map((n) => ({ ...noteOut(n), mine: sameId(n.owner, ctx.caller.user.id) })),
        ),
      }
    },
    title: 'List notes',
  },
  {
    action: 'read',
    description:
      'One note in full. A handwritten note (handwritten: true) is also returned as an image of the page, since its text content is empty.',
    input: { id },
    kind: 'read',
    name: 'get_note',
    resource: 'notes',
    run: async (args, ctx) => {
      const n = await readOne(ctx, 'notes', args.id)
      if (n.trashedAt) throw new ToolError(`Note ${args.id} is in the trash.`)
      const drawing = parseDrawing(n.drawing)
      const images = drawing ? [{ data: (await drawingToPng(drawing)).toString('base64'), mimeType: 'image/png' }] : undefined
      return { images, result: { ...noteOut(n, true), mine: sameId(n.owner, ctx.caller.user.id) }, target: `notes:${n.id}` }
    },
    title: 'Get note',
  },
  {
    action: 'create',
    description: 'Create a personal note (your plan limits apply).',
    input: {
      checklist: checklistInput,
      content: z.string().max(20000).optional(),
      pinned: z.boolean().optional(),
      title: z.string().max(1000).optional(),
    },
    kind: 'write',
    name: 'create_note',
    resource: 'notes',
    run: async (args, ctx) => {
      const n = await ctx.payload.create({
        collection: 'notes',
        data: defined({
          checklist: args.checklist?.map((i: Doc) => ({ done: Boolean(i.done), text: i.text })),
          content: args.content,
          isList: args.checklist ? true : undefined,
          pinned: args.pinned,
          title: args.title,
        }) as never,
        ...asUser(ctx),
      })
      return { result: noteOut(n, true), target: `notes:${n.id}` }
    },
    title: 'Create note',
  },
  {
    action: 'update',
    description: 'Change a note you own or may edit. Only the fields you pass change.',
    input: {
      archived: z.boolean().optional(),
      checklist: checklistInput,
      content: z.string().max(20000).optional(),
      id,
      pinned: z.boolean().optional(),
      title: z.string().max(1000).optional(),
    },
    kind: 'write',
    name: 'update_note',
    resource: 'notes',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'notes', args.id)
      if (current.trashedAt) throw new ToolError(`Note ${args.id} is in the trash.`)
      const n = await ctx.payload.update({
        collection: 'notes',
        data: defined({
          archived: args.archived,
          checklist: args.checklist?.map((i: Doc) => ({ done: Boolean(i.done), text: i.text })),
          content: args.content,
          isList: args.checklist ? true : undefined,
          pinned: args.pinned,
          title: args.title,
        }) as never,
        id: args.id,
        ...asUser(ctx),
      })
      return { result: noteOut(n, true), target: `notes:${n.id}` }
    },
    title: 'Update note',
  },
  {
    action: 'delete',
    description: 'Move a note you own to the trash (it can be restored in the app).',
    destructive: true,
    input: { id },
    kind: 'delete',
    name: 'trash_note',
    resource: 'notes',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'notes', args.id)
      if (!sameId(current.owner, ctx.caller.user.id)) throw new ToolError('Only the owner trashes a note.')
      await ctx.payload.update({ collection: 'notes', data: { trashedAt: new Date().toISOString() }, id: args.id, ...asUser(ctx) })
      return { result: { id: args.id, trashed: true }, target: `notes:${args.id}` }
    },
    title: 'Trash note',
  },
]

// ---------------------------------------------------------------- meetings

const meetingOut = (m: Doc, full = false) => ({
  end: iso(m.end),
  id: m.id,
  location: m.location ?? null,
  project: m.project ? person(m.project) : null,
  start: iso(m.start),
  title: m.title,
  workspace: relId(m.workspace),
  ...(full
    ? {
        actionItems: (m.actionItems ?? []).map((a: Doc) => ({
          assignee: a.assignee ? person(a.assignee) : null,
          done: Boolean(a.done),
          dueDate: iso(a.dueDate),
          text: a.text,
        })),
        agenda: m.agenda ?? '',
        attendees: (m.attendees ?? []).map((a: Doc) => ({ ...person(a.user), present: Boolean(a.present) })),
        guests: (m.guests ?? []).map((g: Doc) => g.name),
        minutes: m.minutes ?? '',
      }
    : {}),
})

const meetingTools: ToolDef[] = [
  {
    action: 'read',
    description: 'Meetings you can see in the workspaces this connection may use, soonest first.',
    input: { from: dateString.optional(), limit, page, projectId: id.optional(), to: dateString.optional(), workspaceId: id.optional() },
    kind: 'read',
    name: 'list_meetings',
    resource: 'meetings',
    run: async (args, ctx) => {
      const ws = args.workspaceId ? [await ctx.scope.workspace(args.workspaceId)] : await ctx.scope.workspaces()
      if (!ws.length) return { result: paged({ docs: [], totalDocs: 0 }, []) }
      const and: Where[] = [{ workspace: { in: ws.map((w) => w.id) } }, { trashedAt: { exists: false } }]
      if (args.projectId) and.push({ project: { equals: (await ctx.scope.project(args.projectId)).id } })
      if (args.from) and.push({ start: { greater_than_equal: iso(args.from) } })
      if (args.to) and.push({ start: { less_than_equal: iso(args.to) } })
      const res = await ctx.payload.find({
        collection: 'meetings',
        depth: 1,
        limit: args.limit ?? 20,
        page: args.page ?? 1,
        populate: POPULATE,
        sort: 'start',
        where: { and },
        ...asUser(ctx),
      })
      return { result: paged(res, res.docs.map((m) => meetingOut(m))) }
    },
    title: 'List meetings',
  },
  {
    action: 'read',
    description: 'One meeting with agenda, minutes, attendees and action items.',
    input: { id },
    kind: 'read',
    name: 'get_meeting',
    resource: 'meetings',
    run: async (args, ctx) => {
      const m = await ctx.payload
        .findByID({ collection: 'meetings', depth: 1, disableErrors: true, id: args.id, populate: POPULATE, ...asUser(ctx) })
        .catch(() => null)
      if (!m) throw new ToolError(`Meeting ${args.id} was not found or you cannot see it.`)
      await ctx.scope.workspace(relId(m.workspace))
      return { result: meetingOut(m, true), target: `meetings:${m.id}` }
    },
    title: 'Get meeting',
  },
  {
    action: 'create',
    description: 'Schedule a meeting in a workspace, optionally for one project.',
    input: {
      agenda: z.string().max(10000).optional(),
      attendeeIds: ids.optional().describe('Workspace member ids.'),
      end: dateString.optional(),
      location: z.string().max(500).optional(),
      projectId: id.optional(),
      start: dateString,
      title: z.string().min(1).max(200),
      workspaceId: id,
    },
    kind: 'write',
    name: 'create_meeting',
    resource: 'meetings',
    run: async (args, ctx) => {
      await ctx.scope.workspace(args.workspaceId)
      if (args.projectId) await ctx.scope.project(args.projectId)
      const m = await ctx.payload.create({
        collection: 'meetings',
        data: defined({
          agenda: args.agenda,
          attendees: args.attendeeIds?.map((user: number) => ({ user })),
          end: args.end ? iso(args.end) : undefined,
          location: args.location,
          project: args.projectId,
          start: iso(args.start),
          title: args.title,
          workspace: args.workspaceId,
        }) as never,
        ...asUser(ctx),
      })
      return { result: meetingOut(m), target: `meetings:${m.id}` }
    },
    title: 'Create meeting',
  },
  {
    action: 'update',
    description: 'Change a meeting (time, place, agenda, minutes). Only the fields you pass change.',
    input: {
      agenda: z.string().max(10000).optional(),
      end: dateString.nullable().optional(),
      id,
      location: z.string().max(500).optional(),
      minutes: z.string().max(50000).optional(),
      start: dateString.optional(),
      title: z.string().min(1).max(200).optional(),
    },
    kind: 'write',
    name: 'update_meeting',
    resource: 'meetings',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'meetings', args.id)
      await ctx.scope.workspace(relId(current.workspace))
      const m = await ctx.payload.update({
        collection: 'meetings',
        data: defined({
          agenda: args.agenda,
          end: args.end === undefined ? undefined : iso(args.end),
          location: args.location,
          minutes: args.minutes,
          start: args.start ? iso(args.start) : undefined,
          title: args.title,
        }) as never,
        id: args.id,
        ...asUser(ctx),
      })
      return { result: meetingOut(m, true), target: `meetings:${m.id}` }
    },
    title: 'Update meeting',
  },
  {
    action: 'delete',
    description: 'Permanently delete a meeting (its creator or the workspace owner). This cannot be undone.',
    destructive: true,
    input: { id },
    kind: 'delete',
    name: 'delete_meeting',
    resource: 'meetings',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'meetings', args.id)
      await ctx.scope.workspace(relId(current.workspace))
      // To the trash, where the creator or the workspace owner can restore it for 30 days.
      await ctx.payload.update({
        collection: 'meetings',
        data: { trashedAt: new Date().toISOString() },
        depth: 0,
        id: args.id,
        ...asUser(ctx),
      })
      return { result: { deleted: true, id: args.id }, target: `meetings:${args.id}` }
    },
    title: 'Delete meeting',
  },
]

// ---------------------------------------------------------------- project reminders

const reminderOut = (r: Doc) => ({
  allDay: Boolean(r.allDay),
  description: r.description ?? '',
  end: iso(r.end),
  id: r.id,
  kind: r.kind,
  mentions: people(r.mentions),
  project: r.project ? person(r.project) : null,
  repeats: Boolean(r.repeats),
  start: iso(r.start),
  title: r.title,
})

const reminderTools: ToolDef[] = [
  {
    action: 'read',
    description: 'Project reminders (calendar events) in the projects this connection may use.',
    input: { from: dateString.optional(), limit, page, projectId: id.optional(), to: dateString.optional() },
    kind: 'read',
    name: 'list_reminders',
    resource: 'reminders',
    run: async (args, ctx) => {
      const projects = args.projectId ? [await ctx.scope.project(args.projectId)] : await ctx.scope.projects()
      if (!projects.length) return { result: paged({ docs: [], totalDocs: 0 }, []) }
      const and: Where[] = [{ project: { in: projects.map((p) => p.id) } }]
      if (args.from) and.push({ start: { greater_than_equal: iso(args.from) } })
      if (args.to) and.push({ start: { less_than_equal: iso(args.to) } })
      const res = await ctx.payload.find({
        collection: 'project-reminders',
        depth: 1,
        limit: args.limit ?? 20,
        page: args.page ?? 1,
        populate: POPULATE,
        sort: 'start',
        where: { and },
        ...asUser(ctx),
      })
      return { result: paged(res, res.docs.map(reminderOut)) }
    },
    title: 'List reminders',
  },
  {
    action: 'create',
    description: 'Add a reminder to a project calendar; mentioned project members are notified.',
    input: {
      allDay: z.boolean().optional(),
      description: z.string().max(5000).optional(),
      end: dateString.optional(),
      mentionIds: ids.optional().describe('Project member ids to notify.'),
      projectId: id,
      start: dateString,
      title: z.string().min(1).max(200),
    },
    kind: 'write',
    name: 'create_reminder',
    resource: 'reminders',
    run: async (args, ctx) => {
      await ctx.scope.project(args.projectId)
      const r = await ctx.payload.create({
        collection: 'project-reminders',
        data: defined({
          allDay: args.allDay,
          description: args.description,
          end: args.end ? iso(args.end) : undefined,
          mentions: args.mentionIds,
          project: args.projectId,
          start: iso(args.start),
          title: args.title,
        }) as never,
        ...asUser(ctx),
      })
      return { result: reminderOut(r), target: `project-reminders:${r.id}` }
    },
    title: 'Create reminder',
  },
  {
    action: 'update',
    description: 'Change a project reminder. Only the fields you pass change.',
    input: {
      allDay: z.boolean().optional(),
      description: z.string().max(5000).optional(),
      end: dateString.nullable().optional(),
      id,
      start: dateString.optional(),
      title: z.string().min(1).max(200).optional(),
    },
    kind: 'write',
    name: 'update_reminder',
    resource: 'reminders',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'project-reminders', args.id)
      await ctx.scope.project(relId(current.project))
      const r = await ctx.payload.update({
        collection: 'project-reminders',
        data: defined({
          allDay: args.allDay,
          description: args.description,
          end: args.end === undefined ? undefined : iso(args.end),
          start: args.start ? iso(args.start) : undefined,
          title: args.title,
        }) as never,
        id: args.id,
        ...asUser(ctx),
      })
      return { result: reminderOut(r), target: `project-reminders:${r.id}` }
    },
    title: 'Update reminder',
  },
  {
    action: 'delete',
    description: 'Permanently delete a project reminder (its creator or a project admin).',
    destructive: true,
    input: { id },
    kind: 'delete',
    name: 'delete_reminder',
    resource: 'reminders',
    run: async (args, ctx) => {
      const current = await readOne(ctx, 'project-reminders', args.id)
      await ctx.scope.project(relId(current.project))
      await ctx.payload.delete({ collection: 'project-reminders', id: args.id, ...asUser(ctx) })
      return { result: { deleted: true, id: args.id }, target: `project-reminders:${args.id}` }
    },
    title: 'Delete reminder',
  },
]

// ---------------------------------------------------------------- context

const contextTool: ToolDef = {
  action: 'read',
  description:
    'Start here: who you act as, the current time, the workspaces this connection may use, what it may do, and its limits.',
  input: {},
  kind: 'read',
  name: 'get_context',
  resource: null,
  run: async (_args, ctx) => ({
    result: {
      connection: ctx.caller.connection.name,
      limits: ctx.caller.limits,
      me: { id: ctx.caller.user.id, name: ctx.caller.user.name ?? null },
      now: new Date().toISOString(),
      permissions: ctx.caller.permissions,
      timeZone: 'Asia/Tehran',
      workspaces: await ctx.scope.workspaces(),
    },
  }),
  title: 'Get context',
}

export const ALL_TOOLS: ToolDef[] = [contextTool, ...projectTools, ...taskTools, ...commentTools, ...labelTools, ...memberTools, ...noteTools, ...meetingTools, ...reminderTools]

/** The tools this caller's switches turn on; the rest are not even listed to the client. */
export const toolsFor = (caller: McpCaller) =>
  ALL_TOOLS.filter((tool) => tool.resource === null || can(caller.permissions, tool.resource, tool.action))
