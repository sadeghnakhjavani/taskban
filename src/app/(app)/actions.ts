'use server'

import configPromise from '@payload-config'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { LOCALE_COOKIE, isLocale } from '@/lib/i18n/messages'
import { getI18n } from '@/lib/i18n/server'
import { setLastSeen } from '@/lib/presence'
import { workspaceRoleOf } from '@/lib/workspace'

/** Switches the interface language (cookie for everyone; saved on the account when signed in). */
export async function setLocale(locale: string) {
  if (!isLocale(locale)) return
  ;(await cookies()).set(LOCALE_COOKIE, locale, {
    httpOnly: false,
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
    sameSite: 'lax',
  })
  const user = await getCurrentUser()
  if (user && user.locale !== locale) {
    const payload = await getPayload({ config: configPromise })
    await payload.update({
      collection: 'users',
      id: user.id,
      data: { locale },
      overrideAccess: false,
      user,
      context: { skipActivity: true },
    })
  }
  revalidatePath('/', 'layout')
}

/** The signed-in user names themself (self-registered accounts start without a name). */
export async function saveName(
  _: unknown,
  form: FormData,
): Promise<{ error?: string; ok?: boolean }> {
  const user = await getCurrentUser()
  if (!user) return { error: 'unauthorized' }
  const name = String(form.get('name') ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 100) return { error: 'invalid' }
  const payload = await getPayload({ config: configPromise })
  await payload.update({
    collection: 'users',
    id: user.id,
    data: { name },
    overrideAccess: false,
    user,
    context: { skipActivity: true },
  })
  revalidatePath('/', 'layout')
  return { ok: true }
}

/** Heartbeat of an open, visible tab: keeps the user's "online" dot green. */
export async function touchPresence() {
  const user = await getCurrentUser()
  if (user) await setLastSeen((await getPayload({ config: configPromise })), user.id, new Date())
}

/** Pins or unpins a project on the signed-in user's own list (only projects they can read). */
export async function setProjectPinned(projectId: number, pinned: boolean) {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(projectId)) return
  const payload = await getPayload({ config: configPromise })
  const visible = await payload.count({
    collection: 'projects',
    overrideAccess: false,
    user,
    where: { id: { equals: projectId } },
  })
  if (!visible.totalDocs) return
  const current = (user.pinnedProjects ?? []).map((p) => (typeof p === 'object' ? p.id : p))
  const next = pinned
    ? [...new Set([...current, projectId])]
    : current.filter((id) => id !== projectId)
  await payload.update({
    collection: 'users',
    id: user.id,
    data: { pinnedProjects: next },
    overrideAccess: false,
    user,
    context: { skipActivity: true },
  })
  revalidatePath('/', 'layout')
}

/** Saves the order of the user's pinned projects (ids not pinned are ignored, other pins keep their place after). */
export async function reorderPinnedProjects(ids: number[]) {
  const user = await getCurrentUser()
  if (!user || !Array.isArray(ids)) return
  const payload = await getPayload({ config: configPromise })
  const current = (user.pinnedProjects ?? []).map((p) => (typeof p === 'object' ? p.id : p))
  const wanted = ids.filter((id, i) => current.includes(id) && ids.indexOf(id) === i)
  const next = [...wanted, ...current.filter((id) => !wanted.includes(id))]
  await payload.update({
    collection: 'users',
    id: user.id,
    data: { pinnedProjects: next },
    overrideAccess: false,
    user,
    context: { skipActivity: true },
  })
  revalidatePath('/', 'layout')
}

/**
 * Copies a project the user can read into a new project they run: name, description, colour,
 * and its non-archived cards (as unassigned to-do cards, in the same order). Members are not
 * copied: like any new project, the copy starts with its creator alone. Needs project-create
 * rights (the workspace owner, within the plan); half-made copies are removed.
 */
export async function copyProject(projectId: number): Promise<{ error?: string; id?: number }> {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(projectId)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  const { t } = await getI18n()

  const source = await payload
    .findByID({ collection: 'projects', id: projectId, depth: 0, overrideAccess: false, user })
    .catch(() => null)
  if (!source) return { error: t('common.error') }

  let copyId: null | number = null
  try {
    const copy = await payload.create({
      collection: 'projects',
      data: {
        color: source.color,
        description: source.description,
        name: t('project.copy.name', { name: source.name }),
      },
      overrideAccess: false,
      user,
    })
    copyId = copy.id

    const context = { skipActivity: true }
    const tasks = await payload.find({
      collection: 'tasks',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      select: {
        checklists: true,
        dependsOn: true,
        dueDate: true,
        order: true,
        priority: true,
        startDate: true,
        status: true,
        title: true,
      },
      sort: 'order',
      user,
      where: { and: [{ project: { equals: projectId } }, { archived: { not_equals: true } }] },
    })
    // Old card id → its copy, to point the copies' dependencies at each other.
    const copies = new Map<number, number>()
    for (const task of tasks.docs) {
      const created = await payload.create({
        collection: 'tasks',
        data: {
          checklists: (task.checklists ?? []).map((c) => ({
            items: (c.items ?? []).map((i) => ({ done: false, text: i.text })),
            title: c.title,
          })),
          dueDate: task.dueDate,
          order: task.order,
          priority: task.priority,
          project: copy.id,
          startDate: task.startDate,
          status: 'todo',
          title: task.title,
        },
        context,
        overrideAccess: true,
      })
      copies.set(task.id, created.id)
    }
    for (const task of tasks.docs) {
      const deps = (task.dependsOn ?? [])
        .map((d) => copies.get(Number(relId(d))))
        .filter((id): id is number => typeof id === 'number')
      if (deps.length)
        await payload.update({
          collection: 'tasks',
          context,
          data: { dependsOn: deps },
          id: copies.get(task.id)!,
          overrideAccess: true,
        })
    }
  } catch (err) {
    if (copyId !== null)
      await payload
        .delete({ collection: 'projects', id: copyId, overrideAccess: true })
        .catch(() => undefined)
    const message = err instanceof Error ? err.message : ''
    return {
      error: /forbidden|not allowed|limit/i.test(message)
        ? t('project.copy.notAllowed')
        : message || t('common.error'),
    }
  }

  revalidatePath('/', 'layout')
  return { id: copyId! }
}

/** The workspace owner (or nobody): the project, read without access, when `user` owns its workspace. */
const ownedProject = async (projectId: number) => {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(projectId)) return null
  const payload = await getPayload({ config: configPromise })
  const project = await payload
    .findByID({ collection: 'projects', id: projectId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!project || (await workspaceRoleOf(user, project.workspace)) !== 'owner') return null
  return { payload, project, user }
}

const setTrashed = async (projectId: number, trashed: boolean) => {
  const { t } = await getI18n()
  const owned = await ownedProject(projectId)
  if (!owned) return { error: t('project.delete.notAllowed') }
  await owned.payload.update({
    collection: 'projects',
    id: projectId,
    data: {
      trashedAt: trashed ? new Date().toISOString() : null,
      trashedBy: trashed ? owned.user.id : null,
    },
    context: { trash: true },
    overrideAccess: true,
    user: owned.user,
  })
  revalidatePath('/', 'layout')
  return { ok: true }
}

/** Moves a project to the trash (the workspace owner only); purged after `TRASH_DAYS`. */
export async function deleteProject(projectId: number): Promise<{ error?: string; ok?: boolean }> {
  return setTrashed(projectId, true)
}

/** Takes a project out of the trash (the workspace owner only). */
export async function restoreProject(projectId: number): Promise<{ error?: string; ok?: boolean }> {
  return setTrashed(projectId, false)
}

/** Deletes a trashed project for good, with its cards, files, labels and log (the owner only). */
export async function purgeProject(projectId: number): Promise<{ error?: string; ok?: boolean }> {
  const { t } = await getI18n()
  const owned = await ownedProject(projectId)
  if (!owned || !owned.project.trashedAt) return { error: t('project.delete.notAllowed') }
  try {
    await owned.payload.delete({ collection: 'projects', id: projectId, overrideAccess: false, user: owned.user })
  } catch {
    return { error: t('common.error') }
  }
  revalidatePath('/', 'layout')
  return { ok: true }
}
