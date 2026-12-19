// @vitest-environment node
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { Invitations } from '@/collections/taskban/Invitations'
import { myPendingInvitations } from '@/lib/invitations'
import { Projects, purgeExpiredProjects } from '@/collections/taskban/Projects'
import { Workspaces } from '@/collections/taskban/Workspaces'
import config from '@/payload.config'
import type { Project, Task, User, Workspace } from '@/payload-types'

let payload: Payload

const as = (m: User) => ({ ...m, collection: 'users' as const })
const asU = (m: User) => ({ user: as(m), overrideAccess: false as const, depth: 0 })
const id = (v: unknown) => (v && typeof v === 'object' ? (v as { id: number }).id : (v as number))

const WIPE = [
  'invitations',
  'notifications',
  'activities',
  'comments',
  'tasks',
  'labels',
  'notes',
  'mindmaps',
  'project-reminders',
  'device-tokens',
  'projects',
  'workspaces',
  'users',
  'otp-codes',
] as const

let owner: User // owns Acme
let adminA: User // project admin of Alpha
let memberB: User // project member, creates tasks
let memberC: User // project member, assignee/approver
let memberD: User // project member, neither creator nor assignee
let wsOnly: User // workspace member in no project
let acme: Workspace
let alpha: Project

const mkUser = (mobile: string, name: string) =>
  payload.create({ collection: 'users', data: { mobile, name } as User, overrideAccess: true })

const call = async (
  endpoints: typeof Invitations.endpoints,
  path: string,
  by: User,
  body: Record<string, unknown> = {},
  routeId?: number,
) => {
  const endpoint = (endpoints || []).find((e) => e.path === path)!
  const req = await createLocalReq({ user: as(by) as never }, payload)
  if (routeId !== undefined) req.routeParams = { id: routeId }
  req.json = async () => body
  const res = await endpoint.handler(req)
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, any> }
}
const send = (by: User, body: Record<string, unknown>) => call(Invitations.endpoints, '/send', by, body)
const answer = (by: User, inv: number, action: 'accept' | 'approve' | 'cancel' | 'reject') =>
  call(Invitations.endpoints, `/:id/${action}`, by, {}, inv)
const userByMobile = async (mobile: string) =>
  (await payload.find({ collection: 'users', where: { mobile: { equals: mobile } }, overrideAccess: true })).docs[0]!

const refreshWs = async () => {
  acme = await payload.findByID({ collection: 'workspaces', id: acme.id, depth: 0, overrideAccess: true })
}
const refreshAlpha = async () => {
  alpha = await payload.findByID({ collection: 'projects', id: alpha.id, depth: 0, overrideAccess: true })
}
const projectRoleOf = (u: User) => alpha.members?.find((m) => id(m.user) === u.id)?.role

const mkTask = (by: User, data: Partial<Task> & { title: string }) =>
  payload.create({ collection: 'tasks', data: { project: alpha.id, ...data } as Task, ...asU(by) })
const patch = (by: User, taskId: number, data: Partial<Task>) =>
  payload.update({ collection: 'tasks', id: taskId, data, ...asU(by) })

describe('TaskBan: workspaces, projects, statuses and approvals', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const collection of WIPE) {
      await payload.delete({ collection, where: { id: { exists: true } }, overrideAccess: true })
    }
  })

  afterAll(async () => {
    await payload?.destroy?.()
  })

  it('a new account owns a free workspace; one own workspace on the free plan', async () => {
    owner = await mkUser('+98 912 000 0001', 'Owner')
    expect(owner.mobile).toBe('+989120000001')
    expect(owner.plan).toBe('free')
    acme = await payload.findByID({
      collection: 'workspaces',
      id: id(owner.activeWorkspace),
      depth: 0,
      overrideAccess: true,
    })
    expect(id(acme.owner)).toBe(owner.id)
    await expect(
      payload.create({ collection: 'workspaces', data: { name: 'Second', owner: owner.id }, ...asU(owner) }),
    ).rejects.toThrow()

    // Nobody is added by id: only through invitations.
    const stranger = await mkUser('09120000099', 'Stranger')
    await expect(
      payload.update({
        collection: 'workspaces',
        id: acme.id,
        data: { members: [{ user: stranger.id, role: 'workspace_member' }] },
        ...asU(owner),
      }),
    ).rejects.toThrow()
  })

  it('only the owner creates projects; free plan: one project, and a trashed one still counts', async () => {
    alpha = await payload.create({ collection: 'projects', data: { name: 'Alpha' }, ...asU(owner) })
    expect(id(alpha.workspace)).toBe(acme.id)
    await expect(
      payload.create({ collection: 'projects', data: { name: 'Beta' }, ...asU(owner) }),
    ).rejects.toThrow()

    expect((await call(Projects.endpoints, '/:id/trash', owner, {}, alpha.id)).status).toBe(200)
    await expect(
      payload.create({ collection: 'projects', data: { name: 'Beta' }, ...asU(owner) }),
    ).rejects.toThrow()
    expect((await call(Projects.endpoints, '/:id/restore', owner, {}, alpha.id)).status).toBe(200)
    await refreshAlpha()
    expect(alpha.trashedAt ?? null).toBeNull()
  })

  it('owner invites to the workspace: the invitee must accept; a workspace member sees no project', async () => {
    const r = await send(owner, { mobile: '09120000006', workspace: acme.id })
    expect(r.status).toBe(200)
    expect(r.body.invitation.status).toBe('pending_invitee')
    wsOnly = await userByMobile('+989120000006')
    await refreshWs()
    expect(acme.members?.some((m) => id(m.user) === wsOnly.id)).toBe(false)

    // Only the invitee answers; twice is a conflict.
    await expect(answer(owner, r.body.invitation.id, 'accept')).rejects.toThrow()
    expect((await answer(wsOnly, r.body.invitation.id, 'accept')).status).toBe(200)
    await expect(answer(wsOnly, r.body.invitation.id, 'accept')).rejects.toThrow()
    await refreshWs()
    expect(acme.members?.find((m) => id(m.user) === wsOnly.id)?.role).toBe('workspace_member')
    await expect(send(owner, { mobile: '09120000006', workspace: acme.id })).rejects.toThrow() // already in

    const projects = await payload.find({ collection: 'projects', ...asU(wsOnly) })
    expect(projects.docs.filter((p) => id(p.workspace) === acme.id)).toHaveLength(0)
    // A workspace member doesn't invite to the workspace.
    await expect(send(wsOnly, { mobile: '09120000050', workspace: acme.id })).rejects.toThrow()
  })

  it('owner invites into a project with a role; rejecting leaves them out', async () => {
    const a = await send(owner, { mobile: '09120000002', project: alpha.id, role: 'admin' })
    expect(a.body.invitation.status).toBe('pending_invitee')
    adminA = await payload.update({ collection: 'users', id: (await userByMobile('+989120000002')).id, data: { name: 'Admin A' }, overrideAccess: true })
    expect((await answer(adminA, a.body.invitation.id, 'accept')).status).toBe(200)

    const b1 = await send(owner, { mobile: '09120000003', project: alpha.id })
    memberB = await userByMobile('+989120000003')
    expect((await answer(memberB, b1.body.invitation.id, 'reject')).status).toBe(200)
    await refreshAlpha()
    expect(projectRoleOf(memberB)).toBeUndefined()
    const b2 = await send(owner, { mobile: '09120000003', project: alpha.id })
    expect((await answer(memberB, b2.body.invitation.id, 'accept')).status).toBe(200)

    await refreshAlpha()
    await refreshWs()
    expect(projectRoleOf(adminA)).toBe('admin')
    expect(projectRoleOf(memberB)).toBe('project_member')
    expect(acme.members?.find((m) => id(m.user) === memberB.id)?.role).toBe('workspace_member')
  })

  it("an admin's invitation of an outsider waits for the owner; of a workspace member it doesn't", async () => {
    // A project member doesn't invite; an admin doesn't invite to the workspace itself.
    await expect(send(memberB, { mobile: '09120000004', project: alpha.id })).rejects.toThrow()
    await expect(send(adminA, { mobile: '09120000004', workspace: acme.id })).rejects.toThrow()

    const c = await send(adminA, { mobile: '09120000004', project: alpha.id })
    expect(c.body.invitation.status).toBe('pending_owner')
    memberC = await userByMobile('+989120000004')
    expect(await myPendingInvitations(memberC)).toHaveLength(0) // not theirs to answer yet
    await expect(answer(memberC, c.body.invitation.id, 'accept')).rejects.toThrow() // not yet
    await expect(answer(adminA, c.body.invitation.id, 'approve')).rejects.toThrow() // owner only
    expect((await answer(owner, c.body.invitation.id, 'approve')).status).toBe(200)
    // The invitee, not yet in the workspace, still sees whom and what it is about.
    const [shown] = await myPendingInvitations(memberC)
    expect(shown).toMatchObject({ invitedBy: 'Admin A', project: 'Alpha', workspace: acme.name })
    expect((await answer(memberC, c.body.invitation.id, 'accept')).status).toBe(200)

    // The owner can turn an admin's invitation down.
    const e = await send(adminA, { mobile: '09120000007', project: alpha.id })
    expect(e.body.invitation.status).toBe('pending_owner')
    expect((await answer(owner, e.body.invitation.id, 'cancel')).status).toBe(200)
    const denied = await payload.findByID({ collection: 'invitations', id: e.body.invitation.id, overrideAccess: true })
    expect(denied.status).toBe('cancelled')

    // Someone already in the workspace goes straight to their own answer.
    const owned = await payload.create({
      collection: 'users',
      data: { mobile: '09120000005', name: 'D' } as User,
      overrideAccess: true,
    })
    const dws = await send(owner, { mobile: owned.mobile, workspace: acme.id })
    expect((await answer(owned, dws.body.invitation.id, 'accept')).status).toBe(200)
    const d = await send(adminA, { mobile: owned.mobile, project: alpha.id })
    expect(d.body.invitation.status).toBe('pending_invitee')
    expect((await answer(owned, d.body.invitation.id, 'accept')).status).toBe(200)
    memberD = owned

    await refreshAlpha()
    expect(projectRoleOf(memberC)).toBe('project_member')
    expect(projectRoleOf(memberD)).toBe('project_member')

    // Invitations are private to the invitee, the sender and the owner.
    const seenByB = await payload.find({ collection: 'invitations', ...asU(memberB) })
    expect(seenByB.docs.every((inv) => id(inv.user) === memberB.id)).toBe(true)
  })

  it('a project admin neither creates nor deletes projects', async () => {
    // (Their own free workspace is another matter: there they are the owner.)
    await expect(
      payload.create({ collection: 'projects', data: { name: 'X', workspace: acme.id }, ...asU(adminA) }),
    ).rejects.toThrow()
    const inAcme = await payload.count({ collection: 'projects', where: { workspace: { equals: acme.id } }, overrideAccess: true })
    expect(inAcme.totalDocs).toBe(1)
    await expect(call(Projects.endpoints, '/:id/trash', adminA, {}, alpha.id)).rejects.toThrow()
    await expect(payload.delete({ collection: 'projects', id: alpha.id, ...asU(adminA) })).rejects.toThrow()
  })

  let t1: Task

  it('members create tasks (status todo) and edit every field but approvers', async () => {
    await expect(mkTask(wsOnly, { title: 'nope' })).rejects.toThrow()
    t1 = await mkTask(memberB, { title: 'Write spec', createdBy: memberC.id } as never)
    expect(t1.status).toBe('todo')
    expect(id(t1.createdBy)).toBe(memberB.id) // not spoofable

    // Not in the project: cannot read it.
    expect((await payload.find({ collection: 'tasks', ...asU(wsOnly) })).totalDocs).toBe(0)

    const edited = await patch(memberD, t1.id, { title: 'Write the spec', status: 'doing', priority: 'high' } as never)
    expect(edited.title).toBe('Write the spec')
    expect(edited.status).toBe('doing')

    await expect(patch(memberD, t1.id, { approvers: [memberD.id] })).rejects.toThrow()
    const byCreator = await patch(memberB, t1.id, { approvers: [memberC.id] })
    expect(byCreator.approvers?.map(id)).toEqual([memberC.id])
    const byAdmin = await patch(adminA, t1.id, { approvers: [] })
    expect(byAdmin.approvers ?? []).toEqual([])
  })

  it('done needs an assignee or approver; approvers default to the assignees', async () => {
    await expect(patch(memberD, t1.id, { status: 'done' })).rejects.toThrow()
    t1 = await patch(memberD, t1.id, { assignees: [memberC.id] })
    expect(t1.approvers?.map(id)).toEqual([memberC.id])
    t1 = await patch(memberD, t1.id, { status: 'done' })
    expect(t1.status).toBe('done')
    expect(t1.completed).toBe(true)
    expect(id(t1.completedBy)).toBe(memberD.id)
    expect(t1.approved).toBe(false)
  })

  it('each approver ticks only their own approval; all must approve; leaving done resets', async () => {
    // Someone else's tick is refused.
    await expect(patch(memberD, t1.id, { approvals: [memberC.id] })).rejects.toThrow()
    await expect(patch(memberD, t1.id, { approvals: [memberD.id] })).rejects.toThrow() // not an approver
    t1 = await patch(memberC, t1.id, { approvals: [memberC.id] })
    expect(t1.approved).toBe(true)

    // A second approver: everyone's ticks are cleared.
    t1 = await patch(adminA, t1.id, { approvers: [memberC.id, adminA.id] })
    expect(t1.approvals ?? []).toEqual([])
    expect(t1.approved).toBe(false)
    t1 = await patch(memberC, t1.id, { approvals: [memberC.id] })
    expect(t1.approved).toBe(false)
    t1 = await patch(adminA, t1.id, { approvals: [memberC.id, adminA.id] })
    expect(t1.approved).toBe(true)

    // Back to doing: ticks reset; no ticking outside done.
    t1 = await patch(memberD, t1.id, { status: 'doing' })
    expect(t1.approvals ?? []).toEqual([])
    expect(t1.approved).toBe(false)
    expect(t1.completed).toBe(false)
    await expect(patch(memberC, t1.id, { approvals: [memberC.id] })).rejects.toThrow()
  })

  it('archived tasks stay readable; only the creator or an admin deletes', async () => {
    const archived = await patch(memberD, t1.id, { archived: true })
    expect(archived.archived).toBe(true)
    await patch(memberD, t1.id, { archived: false })

    await expect(payload.delete({ collection: 'tasks', id: t1.id, ...asU(memberC) })).rejects.toThrow()
    const byAdmin = await mkTask(memberC, { title: 'admin deletes' })
    await payload.delete({ collection: 'tasks', id: byAdmin.id, ...asU(adminA) })
    await payload.delete({ collection: 'tasks', id: t1.id, ...asU(memberB) })
    expect(
      (await payload.count({ collection: 'tasks', where: { id: { in: [t1.id, byAdmin.id] } }, overrideAccess: true }))
        .totalDocs,
    ).toBe(0)
  })

  it('files: anyone adds; creator, assignees and admins rename or remove; removed files are deleted', async () => {
    // Each file is uploaded by the person who puts it on a card (only visible files can be attached).
    const file = (name: string, by: User) =>
      payload.create({
        collection: 'media',
        data: { alt: name },
        file: { data: Buffer.from(name), mimetype: 'text/plain', name: `${name}.txt`, size: name.length },
        ...asU(by),
      })
    const f1 = await file('one', memberB)
    const f2 = await file('two', memberD)
    const f3 = await file('three', memberB)
    const task = await mkTask(memberB, { title: 'with files', assignees: [memberC.id], attachments: [f1.id] })

    // memberD adds a file but cannot rename or remove existing ones.
    const added = await patch(memberD, task.id, { attachments: [f1.id, f2.id] })
    expect(added.attachments?.map(id)).toEqual([f1.id, f2.id])
    await expect(patch(memberD, task.id, { attachments: [f2.id] })).rejects.toThrow()
    await expect(patch(memberD, task.id, { attachmentNames: { [f1.id]: 'renamed' } })).rejects.toThrow()

    // The assignee renames; the admin removes, and the unused file goes with it.
    const renamed = await patch(memberC, task.id, { attachmentNames: { [f1.id]: 'spec.txt' } })
    expect((renamed.attachmentNames as Record<string, string>)[String(f1.id)]).toBe('spec.txt')
    await patch(adminA, task.id, { attachments: [f2.id] })
    expect((await payload.count({ collection: 'media', where: { id: { equals: f1.id } }, overrideAccess: true })).totalDocs).toBe(0)

    // Deleting the task deletes its files, unless another card uses them.
    await mkTask(memberB, { title: 'shares f3', attachments: [f3.id] })
    await patch(memberB, task.id, { attachments: [f2.id, f3.id] })
    await payload.delete({ collection: 'tasks', id: task.id, ...asU(memberB) })
    const left = await payload.find({ collection: 'media', where: { id: { in: [f2.id, f3.id] } }, overrideAccess: true })
    expect(left.docs.map((m) => m.id)).toEqual([f3.id])
  })

  it('labels: only project admins create, edit or delete them; members put them on cards', async () => {
    await expect(
      payload.create({ collection: 'labels', data: { project: alpha.id, name: 'Bug', color: '#F43F5E' }, ...asU(memberB) }),
    ).rejects.toThrow()
    const bug = await payload.create({
      collection: 'labels',
      data: { project: alpha.id, name: 'Bug', color: '#F43F5E' },
      ...asU(adminA),
    })
    const task = await mkTask(memberB, { title: 'labelled', labels: [bug.id] })
    expect(task.labels?.map(id)).toEqual([bug.id])
    await expect(
      payload.update({ collection: 'labels', id: bug.id, data: { name: 'Bugs' }, ...asU(memberB) }),
    ).rejects.toThrow()
    await expect(payload.delete({ collection: 'labels', id: bug.id, ...asU(memberB) })).rejects.toThrow()
  })

  it('notes are private to their owner and shares; a view share cannot edit', async () => {
    const note = await payload.create({
      collection: 'notes',
      data: { title: 'secret', shares: [{ user: memberC.id, permission: 'view' }] },
      ...asU(memberB),
    })
    expect(id(note.owner)).toBe(memberB.id)
    expect((await payload.find({ collection: 'notes', ...asU(memberC) })).docs.map((n) => n.id)).toContain(note.id)
    expect((await payload.find({ collection: 'notes', ...asU(owner) })).totalDocs).toBe(0)
    await expect(
      payload.update({ collection: 'notes', id: note.id, data: { title: 'changed' }, ...asU(memberC) }),
    ).rejects.toThrow()
  })

  it('mindmap optimistic locking rejects stale versions', async () => {
    const mm = await payload.create({ collection: 'mindmaps', data: { title: 'map', data: {} }, ...asU(memberB) })
    expect(mm.version).toBe(1)
    const v2 = await payload.update({
      collection: 'mindmaps',
      id: mm.id,
      data: { data: { a: 1 }, version: 1 },
      ...asU(memberB),
    })
    expect(v2.version).toBe(2)
    await expect(
      payload.update({ collection: 'mindmaps', id: mm.id, data: { data: { a: 2 }, version: 1 }, ...asU(memberB) }),
    ).rejects.toThrow()
  })

  it('removing a workspace member takes them out of its projects; the owner transfers ownership', async () => {
    await payload.update({
      collection: 'workspaces',
      id: acme.id,
      data: { members: (acme.members ?? []).filter((m) => id(m.user) !== memberD.id).map((m) => ({ role: m.role, user: id(m.user) })) },
      ...asU(owner),
    })
    expect((await payload.find({ collection: 'tasks', ...asU(memberD) })).totalDocs).toBe(0)
    const stillIn = await payload.count({ collection: 'projects', where: { 'members.user': { equals: memberD.id } }, overrideAccess: true })
    expect(stillIn.totalDocs).toBe(0)
    await refreshWs()

    const transfer = (by: User, to: number) => call(Workspaces.endpoints, '/:id/transfer-ownership', by, { to }, acme.id)
    await expect(transfer(memberB, memberB.id)).rejects.toThrow()
    expect((await transfer(owner, memberB.id)).status).toBe(200)
    await refreshWs()
    expect(id(acme.owner)).toBe(memberB.id)
    expect(acme.members?.find((m) => id(m.user) === owner.id)?.role).toBe('workspace_member')
    expect((await transfer(memberB, owner.id)).status).toBe(200)
    await refreshWs()
    expect(id(acme.owner)).toBe(owner.id)
  })

  it('trash: hidden from members, restorable; purged for good after 30 days', async () => {
    expect((await call(Projects.endpoints, '/:id/trash', owner, {}, alpha.id)).status).toBe(200)
    expect((await payload.find({ collection: 'tasks', ...asU(memberB) })).totalDocs).toBe(0)
    expect((await payload.find({ collection: 'projects', where: { id: { equals: alpha.id } }, ...asU(memberB) })).totalDocs).toBe(0)
    // The trash fields are not editable directly.
    await expect(
      payload.update({ collection: 'projects', id: alpha.id, data: { trashedAt: null }, ...asU(adminA) }),
    ).rejects.toThrow()

    const req = await createLocalReq({}, payload)
    expect(await purgeExpiredProjects(req, acme.id)).toBe(0) // not yet expired
    await payload.update({
      collection: 'projects',
      id: alpha.id,
      data: { trashedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString() },
      context: { trash: true },
      overrideAccess: true,
    })
    expect(await purgeExpiredProjects(req, acme.id)).toBe(1)
    expect((await payload.count({ collection: 'projects', where: { id: { equals: alpha.id } }, overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'tasks', where: { project: { equals: alpha.id } }, overrideAccess: true })).totalDocs).toBe(0)
  })
})
