// @vitest-environment node
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { mediaRead } from '@/access/taskban/mediaAccess'
import config from '@/payload.config'
import type { Media, Project, Task, User } from '@/payload-types'

let payload: Payload

const as = (m: User) => ({ ...m, collection: 'users' as const })
const asU = (m: User) => ({ user: as(m), overrideAccess: false as const, depth: 0 })
const id = (v: unknown) => (v && typeof v === 'object' ? (v as { id: number }).id : (v as number))

// 1×1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)
const STAMP = Date.now()
// Fresh numbers each run, so leftovers from an aborted run never collide.
const mobile = (n: number) => `0913${String((Math.floor(STAMP / 10) + n) % 10_000_000).padStart(7, '0')}`

let alice: User // owns workspace A, project Alpha
let carol: User // member of Alpha
let bob: User // stranger: own workspace B, project Beta
let alpha: Project
let beta: Project
const made: number[] = []

const mkUser = (mobile: string, name: string) =>
  payload.create({ collection: 'users', data: { mobile, name } as User, overrideAccess: true })

const upload = async (by: User, name: string, data: Record<string, unknown> = {}) => {
  const doc = (await payload.create({
    collection: 'media',
    data: { alt: name, ...data } as never,
    file: { data: PNG, mimetype: 'image/png', name: `mediaacc-${STAMP}-${name}.png`, size: PNG.length },
    ...asU(by),
  })) as Media
  made.push(doc.id)
  return doc
}

/** What `/api/media/file/<name>` decides for this caller. */
const canFetch = async (by: User | null, media: Media) => {
  const req = await createLocalReq(by ? { user: as(by) as never } : {}, payload)
  return (await mediaRead({ data: { filename: media.filename }, isReadingStaticFile: true, req })) === true
}
const listIds = async (by: User) =>
  (await payload.find({ collection: 'media', pagination: false, ...asU(by) })).docs.map((m) => m.id)
const exists = async (mediaId: number) =>
  (await payload.count({ collection: 'media', where: { id: { equals: mediaId } }, overrideAccess: true }))
    .totalDocs > 0
const mkTask = (by: User, project: Project, data: Partial<Task> = {}) =>
  payload.create({ collection: 'tasks', data: { project: project.id, title: 'x', ...data } as Task, ...asU(by) })

describe('media: private by default, no attaching or deleting other people’s files', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    alice = await mkUser(mobile(1), 'Alice')
    bob = await mkUser(mobile(2), 'Bob')
    carol = await mkUser(mobile(3), 'Carol')
    alpha = await payload.create({ collection: 'projects', data: { name: `Alpha ${STAMP}` }, ...asU(alice) })
    beta = await payload.create({ collection: 'projects', data: { name: `Beta ${STAMP}` }, ...asU(bob) })
    const wsA = id(alice.activeWorkspace)
    const ws = await payload.findByID({ collection: 'workspaces', id: wsA, depth: 0, overrideAccess: true })
    await payload.update({
      collection: 'workspaces',
      id: wsA,
      data: { members: [...(ws.members ?? []), { role: 'workspace_member', user: carol.id }] },
      overrideAccess: true,
    })
    alpha = await payload.update({
      collection: 'projects',
      id: alpha.id,
      data: { members: [...(alpha.members ?? []), { role: 'project_member', user: carol.id }] },
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    for (const p of [alpha, beta]) {
      if (!p) continue
      await payload.delete({ collection: 'comments', where: { project: { equals: p.id } }, overrideAccess: true })
      await payload.delete({ collection: 'tasks', where: { project: { equals: p.id } }, overrideAccess: true })
    }
    for (const u of [alice, bob, carol].filter(Boolean)) {
      for (const collection of ['notes', 'mindmaps'] as const)
        await payload.delete({ collection, where: { owner: { equals: u.id } }, overrideAccess: true })
      await payload.update({ collection: 'users', id: u.id, data: { avatar: null }, overrideAccess: true })
    }
    for (const mediaId of made)
      await payload.delete({ collection: 'media', id: mediaId, overrideAccess: true }).catch(() => {})
    await payload?.destroy?.()
  })

  it('an upload records its uploader and starts private, whatever the caller sends', async () => {
    const file = await upload(alice, 'stamp', { scope: 'public', uploadedBy: bob.id })
    expect(id(file.uploadedBy)).toBe(alice.id)
    expect(file.scope).toBe('private')
  })

  it('a card file is seen by the project, not by other workspaces or anonymous callers', async () => {
    const file = await upload(alice, 'card')
    await mkTask(alice, alpha, { attachments: [file.id] })
    expect(await canFetch(alice, file)).toBe(true)
    expect(await canFetch(carol, file)).toBe(true)
    expect(await canFetch(bob, file)).toBe(false)
    expect(await canFetch(null, file)).toBe(false)
    expect(await listIds(carol)).toContain(file.id)
    expect(await listIds(bob)).not.toContain(file.id)
    await expect(payload.findByID({ collection: 'media', id: file.id, ...asU(bob) })).rejects.toThrow()
    await expect(payload.find({ collection: 'media', overrideAccess: false })).rejects.toThrow()
  })

  it('nobody attaches a file they cannot see, nor uses it as their avatar', async () => {
    const file = await upload(alice, 'secret')
    await expect(mkTask(bob, beta, { attachments: [file.id] })).rejects.toThrow()
    const task = await mkTask(bob, beta)
    await expect(
      payload.update({ collection: 'tasks', id: task.id, data: { attachments: [file.id] }, ...asU(bob) }),
    ).rejects.toThrow()
    await expect(
      payload.update({ collection: 'users', id: bob.id, data: { avatar: file.id }, ...asU(bob) }),
    ).rejects.toThrow()
    const own = await upload(bob, 'bobs')
    await expect(mkTask(bob, beta, { attachments: [own.id] })).resolves.toBeTruthy()
  })

  it('an avatar becomes a profile picture any signed-in user can see', async () => {
    const pic = await upload(alice, 'avatar')
    await payload.update({ collection: 'users', id: alice.id, data: { avatar: pic.id }, ...asU(alice) })
    const after = await payload.findByID({ collection: 'media', id: pic.id, overrideAccess: true })
    expect(after.scope).toBe('profile')
    expect(await canFetch(bob, pic)).toBe(true)
    expect(await canFetch(null, pic)).toBe(false)
  })

  it('attach-then-detach never deletes a file someone else still uses', async () => {
    // Alice's avatar is readable to Bob: he may attach it, but detaching must not delete it.
    const pic = id(
      (await payload.findByID({ collection: 'users', id: alice.id, depth: 0, overrideAccess: true })).avatar,
    )
    const task = await mkTask(bob, beta, { attachments: [pic] })
    await payload.update({ collection: 'tasks', id: task.id, data: { attachments: [] }, ...asU(bob) })
    expect(await exists(pic)).toBe(true)

    // A note image Alice also put on a card: removing it from the card keeps it for the note.
    const img = await upload(alice, 'note')
    await payload.create({ collection: 'notes', data: { images: [{ image: img.id }], title: 'n' }, ...asU(alice) })
    const card = await mkTask(alice, alpha, { attachments: [img.id] })
    await payload.update({ collection: 'tasks', id: card.id, data: { attachments: [] }, ...asU(alice) })
    expect(await exists(img.id)).toBe(true)
  })

  it('a file nothing uses any more is removed', async () => {
    const file = await upload(carol, 'loose')
    const card = await mkTask(carol, alpha, { attachments: [file.id] })
    await payload.update({ collection: 'tasks', id: card.id, data: { attachments: [] }, ...asU(carol) })
    expect(await exists(file.id)).toBe(false)
  })

  it('a mind map image: its viewers see it, and its public link opens it', async () => {
    const img = await upload(alice, 'mindmap')
    const map = await payload.create({
      collection: 'mindmaps',
      data: { data: { root: { data: { image: `/api/media/file/${img.filename}`, text: 'x' } } }, title: 'm' },
      ...asU(alice),
    })
    expect(await canFetch(alice, img)).toBe(true)
    expect(await canFetch(null, img)).toBe(false)
    expect(await canFetch(bob, img)).toBe(false)
    await payload.update({
      collection: 'mindmaps',
      id: map.id,
      data: { shareToken: `tok-${STAMP}` },
      overrideAccess: true,
    })
    expect(await canFetch(null, img)).toBe(true)
    // Detaching it from a card keeps it: the mind map uses it.
    const card = await mkTask(alice, alpha, { attachments: [img.id] })
    await payload.update({ collection: 'tasks', id: card.id, data: { attachments: [] }, ...asU(alice) })
    expect(await exists(img.id)).toBe(true)
  })
})
