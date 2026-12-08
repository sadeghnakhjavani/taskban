// @vitest-environment node
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadTaskRows } from '@/app/(app)/taskRows'
import { Projects } from '@/collections/taskban/Projects'
import config from '@/payload.config'
import type { Project, Task, User } from '@/payload-types'

let payload: Payload

const as = (m: User) => ({ ...m, collection: 'users' as const })

const WIPE = [
  'notifications',
  'activities',
  'comments',
  'tasks',
  'labels',
  'lists',
  'notes',
  'mindmaps',
  'calendar-events',
  'device-tokens',
  'projects',
  'users',
  'otp-codes',
] as const

let owner: User
let adminA: User // project admin
let memberB: User // assignee
let memberC: User // task creator, not assignee
let viewerV: User
let outsider: User // org member, not in project
let project: Project
let listId: number

const mkMember = (phone: string, name: string) =>
  payload.create({
    collection: 'users',
    data: { mobile: phone, name } as User,
    overrideAccess: true,
  })

describe('TaskBan phase 1', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // The owner can't be deleted; demote via the transfer context first.
    await payload.update({
      collection: 'users',
      where: { orgRole: { equals: 'owner' } },
      data: { orgRole: 'admin' },
      overrideAccess: true,
      context: { ownershipTransfer: true },
    })
    for (const collection of WIPE) {
      await payload.delete({ collection, where: { id: { exists: true } }, overrideAccess: true })
    }
  })

  afterAll(async () => {
    await payload?.destroy?.()
  })

  it('first member becomes owner; owner cannot be assigned directly', async () => {
    owner = await mkMember('+98 912 000 0001', 'Owner')
    expect(owner.orgRole).toBe('owner')
    expect(owner.mobile).toBe('+989120000001') // normalized

    adminA = await mkMember('۰۹۱۲۰۰۰۰۰۰۲', 'Admin A')
    expect(adminA.orgRole).toBe('member')
    memberB = await mkMember('09120000003', 'User B')
    memberC = await mkMember('09120000004', 'User C')
    viewerV = await mkMember('09120000005', 'Viewer V')
    outsider = await mkMember('09120000006', 'Outsider')

    await expect(
      payload.update({
        collection: 'users',
        id: memberB.id,
        data: { orgRole: 'owner' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()
  })

  it('org owner creates project; project admin creates a list', async () => {
    project = await payload.create({
      collection: 'projects',
      data: {
        name: 'Alpha',
        members: [
          { user: adminA.id, role: 'admin' },
          { user: memberB.id, role: 'member' },
          { user: memberC.id, role: 'member' },
          { user: viewerV.id, role: 'viewer' },
        ],
      },
      user: as(owner),
      overrideAccess: false,
    })

    await expect(
      payload.create({
        collection: 'projects',
        data: { name: 'Nope' },
        user: as(memberB),
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    const list = await payload.create({
      collection: 'lists',
      data: { project: project.id, title: 'Todo', order: 'a0' },
      user: as(adminA),
      overrideAccess: false,
    })
    listId = list.id

    await expect(
      payload.create({
        collection: 'lists',
        data: { project: project.id, title: 'X', order: 'a1' },
        user: as(memberB),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  let t1: Task

  it('viewer cannot create a task; member can, and createdBy cannot be spoofed', async () => {
    await expect(
      payload.create({
        collection: 'tasks',
        data: { project: project.id, list: listId, title: 'v', order: 'a0' },
        user: as(viewerV),
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    t1 = await payload.create({
      collection: 'tasks',
      data: {
        project: project.id,
        list: listId,
        title: 'T1',
        order: 'a0',
        assignees: [memberB.id],
        createdBy: memberB.id, // spoof attempt
        completedBy: memberC.id, // spoof attempt
      },
      user: as(memberC),
      overrideAccess: false,
      depth: 0,
    })
    expect(t1.createdBy).toBe(memberC.id)
    expect(t1.completedBy ?? null).toBeNull()
  })

  it('outsider cannot read project tasks', async () => {
    const res = await payload.find({
      collection: 'tasks',
      user: as(outsider),
      overrideAccess: false,
    })
    expect(res.totalDocs).toBe(0)
  })

  it('non-assignee member cannot edit the task', async () => {
    await expect(
      payload.update({
        collection: 'tasks',
        id: t1.id,
        data: { title: 'hacked' },
        user: as(memberC),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('project admin can edit but cannot tick completion — even by adding self as assignee', async () => {
    const edited = await payload.update({
      collection: 'tasks',
      id: t1.id,
      data: { title: 'T1 edited' },
      user: as(adminA),
      overrideAccess: false,
      depth: 0,
    })
    expect(edited.title).toBe('T1 edited')

    await expect(
      payload.update({
        collection: 'tasks',
        id: t1.id,
        data: { completed: true },
        user: as(adminA),
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'tasks',
        id: t1.id,
        data: { assignees: [memberB.id, adminA.id], completed: true },
        user: as(adminA),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('assignee completes the task; completedBy is server-set', async () => {
    const done = await payload.update({
      collection: 'tasks',
      id: t1.id,
      data: { completed: true, completedBy: adminA.id },
      user: as(memberB),
      overrideAccess: false,
      depth: 0,
    })
    expect(done.completed).toBe(true)
    expect(done.completedBy).toBe(memberB.id)
    expect(done.completedAt).toBeTruthy()
  })

  it('only the creator can delete a task — not an assignee, not the project admin', async () => {
    for (const who of [memberB, adminA])
      await expect(
        payload.delete({
          collection: 'tasks',
          id: t1.id,
          user: as(who),
          overrideAccess: false,
        }),
      ).rejects.toThrow()

    await payload.delete({
      collection: 'tasks',
      id: t1.id,
      user: as(memberC),
      overrideAccess: false,
    })
    const gone = await payload.find({
      collection: 'tasks',
      where: { id: { equals: t1.id } },
      overrideAccess: true,
    })
    expect(gone.totalDocs).toBe(0)
  })

  it('deleting a task deletes its attachments, unless something else uses them', async () => {
    const file = (name: string) =>
      payload.create({
        collection: 'media',
        data: { alt: name },
        file: {
          data: Buffer.from(name),
          mimetype: 'text/plain',
          name: `${name}.txt`,
          size: name.length,
        },
        overrideAccess: true,
      })
    const own = await file('only-here')
    const shared = await file('shared')
    const mk = (title: string, attachments: number[]) =>
      payload.create({
        collection: 'tasks',
        data: { project: project.id, list: listId, title, attachments },
        user: as(memberC),
        overrideAccess: false,
        depth: 0,
      })
    const doomed = await mk('with files', [own.id, shared.id])
    const keeper = await mk('keeps shared', [shared.id])

    await payload.delete({
      collection: 'tasks',
      id: doomed.id,
      user: as(memberC),
      overrideAccess: false,
    })
    const left = await payload.find({
      collection: 'media',
      where: { id: { in: [own.id, shared.id] } },
      overrideAccess: true,
      depth: 0,
    })
    expect(left.docs.map((m) => m.id)).toEqual([shared.id])

    await payload.delete({ collection: 'tasks', id: keeper.id, overrideAccess: true })
    expect(
      (
        await payload.count({
          collection: 'media',
          where: { id: { equals: shared.id } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
  })

  it('labels: members create; only project admins edit or delete', async () => {
    const asMember = (m: User) => ({ user: as(m), overrideAccess: false as const, depth: 0 })

    await expect(
      payload.create({
        collection: 'labels',
        data: { project: project.id, name: 'Nope', color: '#6366f1' },
        ...asMember(viewerV),
      }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'labels',
        data: { project: project.id, name: 'Nope', color: '#6366f1' },
        ...asMember(outsider),
      }),
    ).rejects.toThrow()

    const byB = await payload.create({
      collection: 'labels',
      data: { project: project.id, name: '  Bug ', color: '#F43F5E', createdBy: memberC.id },
      ...asMember(memberB),
    })
    expect(byB.name).toBe('Bug')
    expect(byB.color).toBe('#f43f5e')
    expect(byB.createdBy).toBe(memberB.id) // not spoofable

    // Unique per project, ignoring case and spaces.
    await expect(
      payload.create({
        collection: 'labels',
        data: { project: project.id, name: 'bug', color: '#6366f1' },
        ...asMember(memberC),
      }),
    ).rejects.toThrow(/already exists/)
    // Only hex colors.
    await expect(
      payload.create({
        collection: 'labels',
        data: { project: project.id, name: 'Red', color: 'red' },
        ...asMember(memberC),
      }),
    ).rejects.toThrow()

    const byC = await payload.create({
      collection: 'labels',
      data: { project: project.id, name: 'Feature', color: '#10b981' },
      ...asMember(memberC),
    })
    // Members can't edit or delete any label, not even their own.
    for (const id of [byB.id, byC.id]) {
      await expect(
        payload.update({ collection: 'labels', id, data: { name: 'Mine' }, ...asMember(memberC) }),
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection: 'labels', id, ...asMember(memberC) }),
      ).rejects.toThrow()
    }

    // Renaming onto another label's name is a duplicate too; keeping its own name is not.
    await expect(
      payload.update({
        collection: 'labels',
        id: byC.id,
        data: { name: 'BUG' },
        ...asMember(adminA),
      }),
    ).rejects.toThrow(/already exists/)
    const recolored = await payload.update({
      collection: 'labels',
      id: byC.id,
      data: { name: 'Feature', color: '#0ea5e9' },
      ...asMember(adminA),
    })
    expect(recolored.color).toBe('#0ea5e9')

    // The project admin edits and deletes anyone's label; the project never changes.
    const other = await payload.create({
      collection: 'projects',
      data: { name: 'Other' },
      user: as(owner),
      overrideAccess: false,
    })
    const renamed = await payload.update({
      collection: 'labels',
      id: byB.id,
      data: { name: 'Defect', project: other.id },
      ...asMember(adminA),
    })
    expect(renamed.name).toBe('Defect')
    expect(renamed.project).toBe(project.id)
    expect(renamed.createdBy).toBe(memberB.id)

    // The same name is fine in another project.
    await payload.create({
      collection: 'labels',
      data: { project: other.id, name: 'Feature', color: '#10b981' },
      user: as(owner),
      overrideAccess: false,
    })

    // Deleting a label takes it off the cards that carry it.
    const task = await payload.create({
      collection: 'tasks',
      data: {
        project: project.id,
        list: listId,
        title: 'Labelled',
        labels: [byB.id, byC.id],
      } as never,
      ...asMember(memberC),
    })
    await payload.delete({ collection: 'labels', id: byB.id, ...asMember(adminA) })
    await payload.delete({ collection: 'labels', id: byC.id, ...asMember(adminA) })
    const after = await payload.findByID({
      collection: 'tasks',
      id: task.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.labels ?? []).toEqual([])
    await payload.delete({ collection: 'tasks', id: task.id, overrideAccess: true })
    await payload.delete({ collection: 'projects', id: other.id, overrideAccess: true })
  })

  it('task lists: members see their own cards, project admins all, org owner everything', async () => {
    const mine = await payload.create({
      collection: 'tasks',
      data: { project: project.id, list: listId, title: 'For B', assignees: [memberB.id] } as never,
      overrideAccess: true,
      depth: 0,
    })
    const nobody = await payload.create({
      collection: 'tasks',
      data: { project: project.id, list: listId, title: 'Unassigned' } as never,
      overrideAccess: true,
      depth: 0,
    })
    const rows = async (u: User, projectId?: number) =>
      (await loadTaskRows(payload, as(u) as User, projectId)).tasks.map((t) => t.id)

    for (const scope of [undefined, project.id]) {
      const forB = await rows(memberB, scope)
      expect(forB).toContain(mine.id)
      expect(forB).not.toContain(nobody.id)

      for (const u of [adminA, owner]) {
        const all = await rows(u, scope)
        expect(all).toEqual(expect.arrayContaining([mine.id, nobody.id]))
      }
      expect(await rows(outsider, scope)).toEqual([])
    }
    expect((await loadTaskRows(payload, as(memberB) as User)).mineOnly).toBe(true)
    expect((await loadTaskRows(payload, as(adminA) as User)).mineOnly).toBe(false)

    await payload.delete({ collection: 'tasks', id: mine.id, overrideAccess: true })
    await payload.delete({ collection: 'tasks', id: nobody.id, overrideAccess: true })
  })

  it('computes task and project progress (incl. task without checklist)', async () => {
    const plain = await payload.create({
      collection: 'tasks',
      data: {
        project: project.id,
        list: listId,
        title: 'plain',
        order: 'b0',
        assignees: [memberB.id],
      },
      user: as(adminA),
      overrideAccess: false,
      depth: 0,
    })
    expect([plain.progressDone, plain.progressTotal]).toEqual([0, 1])

    const withList = await payload.create({
      collection: 'tasks',
      data: {
        project: project.id,
        list: listId,
        title: 'with checklist',
        order: 'b1',
        assignees: [memberB.id],
        checklists: [{ title: 'cl', items: [{ text: '1' }, { text: '2' }, { text: '3' }] }],
      },
      user: as(adminA),
      overrideAccess: false,
      depth: 0,
    })
    expect([withList.progressDone, withList.progressTotal]).toEqual([0, 3])

    const tickTwo = (t: Task) =>
      t.checklists!.map((cl) => ({
        ...cl,
        items: cl.items!.map((it, i) => ({ ...it, done: i < 2 })),
      }))

    // admin cannot tick checklist items
    await expect(
      payload.update({
        collection: 'tasks',
        id: withList.id,
        data: { checklists: tickTwo(withList) },
        user: as(adminA),
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    const ticked = await payload.update({
      collection: 'tasks',
      id: withList.id,
      data: { checklists: tickTwo(withList) },
      user: as(memberB),
      overrideAccess: false,
      depth: 0,
    })
    expect([ticked.progressDone, ticked.progressTotal]).toEqual([2, 3])
    expect(ticked.checklists![0].items![0].doneBy).toBe(memberB.id)

    await payload.update({
      collection: 'tasks',
      id: plain.id,
      data: { completed: true },
      user: as(memberB),
      overrideAccess: false,
    })

    const p = await payload.findByID({
      collection: 'projects',
      id: project.id,
      overrideAccess: true,
    })
    expect([p.progressDone, p.progressTotal]).toEqual([3, 4])

    const acts = await payload.count({
      collection: 'activities',
      where: { project: { equals: project.id } },
      overrideAccess: true,
    })
    expect(acts.totalDocs).toBeGreaterThan(0)
  })

  it('notes are visible only to owner and shares; view share cannot edit', async () => {
    const note = await payload.create({
      collection: 'notes',
      data: { title: 'secret', shares: [{ user: memberC.id, permission: 'view' }] },
      user: as(memberB),
      overrideAccess: false,
      depth: 0,
    })
    expect(note.owner).toBe(memberB.id)

    const byC = await payload.find({
      collection: 'notes',
      user: as(memberC),
      overrideAccess: false,
    })
    expect(byC.docs.map((n) => n.id)).toContain(note.id)

    const byA = await payload.find({ collection: 'notes', user: as(adminA), overrideAccess: false })
    expect(byA.totalDocs).toBe(0)

    const byOwner = await payload.find({
      collection: 'notes',
      user: as(owner),
      overrideAccess: false,
    })
    expect(byOwner.totalDocs).toBe(0) // even the org owner can't read private notes

    await expect(
      payload.update({
        collection: 'notes',
        id: note.id,
        data: { title: 'changed' },
        user: as(memberC),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('mindmap optimistic locking rejects stale versions', async () => {
    const mm = await payload.create({
      collection: 'mindmaps',
      data: { title: 'map', data: {} },
      user: as(memberB),
      overrideAccess: false,
      depth: 0,
    })
    expect(mm.version).toBe(1)
    const v2 = await payload.update({
      collection: 'mindmaps',
      id: mm.id,
      data: { data: { a: 1 }, version: 1 },
      user: as(memberB),
      overrideAccess: false,
    })
    expect(v2.version).toBe(2)
    await expect(
      payload.update({
        collection: 'mindmaps',
        id: mm.id,
        data: { data: { a: 2 }, version: 1 },
        user: as(memberB),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('mentions create in-app notifications visible only to the recipient', async () => {
    const t = await payload.create({
      collection: 'tasks',
      data: { project: project.id, list: listId, title: 'c', order: 'c0' },
      user: as(memberC),
      overrideAccess: false,
      depth: 0,
    })
    const comment = await payload.create({
      collection: 'comments',
      data: { task: t.id, body: 'hi @B', mentions: [memberB.id] } as never,
      user: as(memberC),
      overrideAccess: false,
      depth: 0,
    })
    expect(comment.project).toBe(project.id)
    expect(comment.author).toBe(memberC.id)

    const forB = await payload.find({
      collection: 'notifications',
      user: as(memberB),
      overrideAccess: false,
    })
    expect(forB.totalDocs).toBe(1)
    const forC = await payload.find({
      collection: 'notifications',
      user: as(memberC),
      overrideAccess: false,
    })
    expect(forC.totalDocs).toBe(0)
  })

  it('free plan: one own project with full control, three notes, own activity; invites add more', async () => {
    const guest = await payload.create({
      collection: 'users',
      data: { mobile: '09120000077', orgRole: 'owner', kind: 'human' } as User,
      context: { selfRegistration: true },
      overrideAccess: true,
    })
    // Self-registration never makes anyone owner, whatever the data says.
    expect(guest.orgRole).toBe('guest')
    const me = as(guest)
    const asGuest = { user: me, overrideAccess: false } as const

    // Staff don't see unrelated sign-ups; the guest sees only themself.
    const seenByMember = await payload.find({
      collection: 'users',
      user: as(memberB),
      overrideAccess: false,
      pagination: false,
    })
    expect(seenByMember.docs.map((u) => u.id)).not.toContain(guest.id)
    const visible = await payload.find({ collection: 'users', ...asGuest, pagination: false })
    expect(visible.docs.map((u) => u.id)).toEqual([guest.id])

    // Three notes, not four; and no sharing with strangers.
    await expect(
      payload.create({
        collection: 'notes',
        data: { title: 'x', shares: [{ user: outsider.id, permission: 'view' }] },
        ...asGuest,
      }),
    ).rejects.toThrow()
    for (const title of ['n1', 'n2', 'n3'])
      await payload.create({ collection: 'notes', data: { title }, ...asGuest })
    await expect(
      payload.create({ collection: 'notes', data: { title: 'n4' }, ...asGuest }),
    ).rejects.toThrow()

    // One project of their own: they become its admin, and nobody they list is added.
    const own = await payload.create({
      collection: 'projects',
      data: {
        name: 'Mine',
        members: [
          { user: memberB.id, role: 'admin' },
          { user: outsider.id, role: 'member' },
        ],
      },
      ...asGuest,
    })
    expect(own.members?.map((m) => (typeof m.user === 'object' ? m.user.id : m.user))).toEqual([
      guest.id,
    ])
    // Nor can they pull someone in later by id (only by invitation), or share a note with a stranger.
    await expect(
      payload.update({
        collection: 'projects',
        id: own.id,
        data: {
          members: [
            { user: guest.id, role: 'admin' },
            { user: outsider.id, role: 'member' },
          ],
        },
        ...asGuest,
      }),
    ).rejects.toThrow()
    expect(
      (await payload.find({ collection: 'users', ...asGuest, pagination: false })).docs.map(
        (u) => u.id,
      ),
    ).toEqual([guest.id])
    const ownCreator = typeof own.createdBy === 'object' ? own.createdBy?.id : own.createdBy
    expect(ownCreator).toBe(guest.id)
    expect(
      own.members?.find((m) => (typeof m.user === 'object' ? m.user.id : m.user) === guest.id)
        ?.role,
    ).toBe('admin')
    await expect(
      payload.create({ collection: 'projects', data: { name: 'Second' }, ...asGuest }),
    ).rejects.toThrow()
    // Staff members still can't create projects (only org owner/admin).
    await expect(
      payload.create({
        collection: 'projects',
        data: { name: 'Staff' },
        user: as(memberB),
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Everything inside their project: columns, labels, tasks, comments, calendar.
    const list = await payload.create({
      collection: 'lists',
      data: { project: own.id, title: 'Todo', order: 'a0' },
      ...asGuest,
    })
    const label = await payload.create({
      collection: 'labels',
      data: { project: own.id, name: 'bug', color: '#f43f5e' },
      ...asGuest,
    })
    const task = await payload.create({
      collection: 'tasks',
      data: {
        project: own.id,
        list: list.id,
        title: 'First',
        order: 'a0',
        labels: [label.id],
        assignees: [guest.id],
      } as never,
      ...asGuest,
    })
    await payload.update({
      collection: 'tasks',
      id: task.id,
      data: { completed: true },
      ...asGuest,
    })
    await payload.create({
      collection: 'comments',
      data: { task: task.id, body: 'hi' } as never,
      ...asGuest,
    })
    await payload.create({
      collection: 'calendar-events',
      data: { project: own.id, title: 'Kickoff', start: new Date().toISOString() } as never,
      ...asGuest,
    })

    // Monitoring: their own actions are in the activity log they can read.
    const mine = await payload.find({
      collection: 'activities',
      ...asGuest,
      where: { actor: { equals: guest.id } },
      pagination: false,
    })
    const kinds = new Set(mine.docs.map((a) => `${a.action}:${a.entityType}`))
    for (const k of [
      'create:project',
      'create:list',
      'create:task',
      'update:task',
      'create:comment',
    ])
      expect(kinds).toContain(k)

    const invite = async (by: User, body: Record<string, unknown>) => {
      const endpoint = (Projects.endpoints || []).find((e) => e.path === '/:id/invite')!
      const req = await createLocalReq({ user: as(by) as never }, payload)
      req.routeParams = { id: project.id }
      req.json = async () => body
      return endpoint.handler(req)
    }

    // Only the project admin invites; a brand-new number gets a free account on the spot.
    await expect(invite(memberB, { mobile: '09120000077' })).rejects.toThrow()
    const res = await invite(adminA, { mobile: '09120000077', role: 'member' })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { created: boolean }).created).toBe(false)
    const fresh = (await (await invite(adminA, { mobile: '09120000078' })).json()) as {
      created: boolean
      member: { id: number }
    }
    expect(fresh.created).toBe(true)
    expect(
      (await payload.findByID({ collection: 'users', id: fresh.member.id, overrideAccess: true }))
        .orgRole,
    ).toBe('guest')

    // Invited projects don't use up the quota and show up next to their own.
    const nowProjects = await payload.find({ collection: 'projects', ...asGuest })
    expect(nowProjects.docs.map((p) => p.id).sort()).toEqual([project.id, own.id].sort())
    const people = await payload.find({ collection: 'users', ...asGuest, pagination: false })
    const ids = people.docs.map((u) => u.id)
    expect(ids).toContain(adminA.id)
    expect(ids).not.toContain(outsider.id)
    const nowSeen = await payload.find({
      collection: 'users',
      user: as(memberB),
      overrideAccess: false,
      pagination: false,
    })
    expect(nowSeen.docs.map((u) => u.id)).toContain(guest.id)

    // Their own project goes away with its board data before the suite's cascade test.
    await payload.delete({ collection: 'projects', id: own.id, ...asGuest })
  })

  it('boards start with one list and always keep one active list', async () => {
    const asOwner = { user: as(owner), overrideAccess: false } as const
    const board = await payload.create({
      collection: 'projects',
      data: { name: 'Board rules' },
      ...asOwner,
    })
    const lists = await payload.find({
      collection: 'lists',
      where: { project: { equals: board.id } },
      ...asOwner,
    })
    expect(lists.docs).toHaveLength(1)
    const todo = lists.docs[0]!
    expect(todo.order).toBeTruthy()

    // The only active list can't be archived or deleted.
    await expect(
      payload.update({ collection: 'lists', id: todo.id, data: { archived: true }, ...asOwner }),
    ).rejects.toThrow(/at least one active list/)
    await expect(payload.delete({ collection: 'lists', id: todo.id, ...asOwner })).rejects.toThrow()

    // The default list is ordinary: rename it, then archive it once another list is active.
    await payload.update({
      collection: 'lists',
      id: todo.id,
      data: { title: 'Backlog', color: '#10b981' },
      ...asOwner,
    })
    const doing = await payload.create({
      collection: 'lists',
      data: { project: board.id, title: 'Doing' } as never,
      ...asOwner,
    })
    expect(doing.order > todo.order).toBe(true)
    await payload.update({ collection: 'lists', id: todo.id, data: { archived: true }, ...asOwner })
    await expect(
      payload.update({ collection: 'lists', id: doing.id, data: { archived: true }, ...asOwner }),
    ).rejects.toThrow()

    // Archived lists take no new cards; cards get an order when none is given.
    await expect(
      payload.create({
        collection: 'tasks',
        data: { project: board.id, list: todo.id, title: 'x' } as never,
        ...asOwner,
      }),
    ).rejects.toThrow(/archived/)
    const a = await payload.create({
      collection: 'tasks',
      data: { project: board.id, list: doing.id, title: 'a' } as never,
      ...asOwner,
    })
    const b = await payload.create({
      collection: 'tasks',
      data: { project: board.id, list: doing.id, title: 'b' } as never,
      ...asOwner,
    })
    expect(b.order > a.order).toBe(true)

    // Restoring brings it back; deleting the project still takes every list with it.
    await payload.update({
      collection: 'lists',
      id: todo.id,
      data: { archived: false },
      ...asOwner,
    })
    await payload.delete({ collection: 'projects', id: board.id, ...asOwner })
    expect(
      (
        await payload.count({
          collection: 'lists',
          where: { project: { equals: board.id } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
  })

  it('a card changes project only with the move context; its comments follow', async () => {
    const other = await payload.create({
      collection: 'projects',
      data: { name: 'Beta', members: [{ user: memberB.id, role: 'member' }] },
      user: as(owner),
      overrideAccess: false,
    })
    const otherList = await payload.create({
      collection: 'lists',
      data: { project: other.id, title: 'Inbox', order: 'b0' },
      overrideAccess: true,
    })
    const card = await payload.create({
      collection: 'tasks',
      data: { project: project.id, list: listId, title: 'Mover', assignees: [memberB.id] },
      user: as(memberB),
      overrideAccess: false,
      depth: 0,
    })
    await payload.create({
      collection: 'comments',
      data: { task: card.id, body: 'hello' } as never,
      user: as(memberB),
      overrideAccess: false,
    })

    // A plain update cannot change the project (nor put the card in another project's list).
    await expect(
      payload.update({
        collection: 'tasks',
        id: card.id,
        data: { project: other.id, list: otherList.id },
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    const moved = await payload.update({
      collection: 'tasks',
      id: card.id,
      data: { project: other.id, list: otherList.id, labels: [] },
      context: { moveProject: true },
      overrideAccess: true,
      depth: 0,
    })
    expect(moved.project).toBe(other.id)
    expect(moved.list).toBe(otherList.id)

    await payload.update({
      collection: 'comments',
      where: { task: { equals: card.id } },
      data: { project: other.id, task: card.id },
      context: { moveProject: true, skipActivity: true },
      overrideAccess: true,
    })
    const comments = await payload.find({
      collection: 'comments',
      where: { task: { equals: card.id } },
      overrideAccess: true,
      depth: 0,
    })
    expect(comments.docs.map((c) => c.project)).toEqual([other.id])

    // Without the context, a later update keeps the new project.
    const kept = await payload.update({
      collection: 'tasks',
      id: card.id,
      data: { project: project.id, title: 'Mover 2' },
      overrideAccess: true,
      depth: 0,
    })
    expect(kept.project).toBe(other.id)
  })

  it('the activity log stores only real changes, with relations as ids', async () => {
    const card = await payload.create({
      collection: 'tasks',
      data: { project: project.id, list: listId, title: 'Logged' },
      overrideAccess: true,
      depth: 0,
    })
    const latest = async () =>
      (
        await payload.find({
          collection: 'activities',
          where: {
            and: [{ entityType: { equals: 'task' } }, { entityId: { equals: String(card.id) } }],
          },
          sort: '-createdAt',
          limit: 1,
          overrideAccess: true,
          depth: 0,
        })
      ).docs[0]!

    // `depth: 2` returns populated relations; they must not count as changes.
    await payload.update({
      collection: 'tasks',
      id: card.id,
      data: { title: 'Logged 2' },
      overrideAccess: true,
      depth: 2,
    })
    const titleOnly = (await latest()).diff as Record<string, { from: unknown; to: unknown }>
    expect(Object.keys(titleOnly)).toEqual(['title'])

    await payload.update({
      collection: 'tasks',
      id: card.id,
      data: { assignees: [memberB.id] },
      overrideAccess: true,
      depth: 2,
    })
    const assignees = (await latest()).diff as Record<string, { from: unknown; to: unknown }>
    expect(Object.keys(assignees)).toEqual(['assignees'])
    expect(assignees.assignees!.to).toEqual([memberB.id])
  })

  it('deleting a project cascades its board data and activity log', async () => {
    await payload.delete({
      collection: 'projects',
      id: project.id,
      user: as(owner),
      overrideAccess: false,
    })
    for (const collection of ['tasks', 'lists', 'comments', 'activities'] as const) {
      const { totalDocs } = await payload.count({
        collection,
        where: { project: { equals: project.id } },
        overrideAccess: true,
      })
      expect(totalDocs).toBe(0)
    }
  })
})
