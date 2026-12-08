'use server'

import configPromise from '@payload-config'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'
import { DEFAULT_LIST_TITLE } from '@/collections/taskban/Projects'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { LOCALE_COOKIE, isLocale } from '@/lib/i18n/messages'
import { getI18n } from '@/lib/i18n/server'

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

/**
 * Copies a project the user can read into a new project they run: name, description, colour,
 * its active lists and their open and done cards (as open cards, unassigned). Members are not
 * copied: like any new project, the copy starts with its creator alone. Needs project-create
 * rights (org owner/admin, or a free-plan user under quota); half-made copies are removed.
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
      context: { skipDefaultList: true },
      overrideAccess: false,
      user,
    })
    copyId = copy.id

    const context = { skipActivity: true }
    const [lists, tasks] = await Promise.all([
      payload.find({
        collection: 'lists',
        depth: 0,
        overrideAccess: false,
        pagination: false,
        user,
        where: { and: [{ project: { equals: projectId } }, { archived: { not_equals: true } }] },
      }),
      payload.find({
        collection: 'tasks',
        depth: 0,
        overrideAccess: false,
        pagination: false,
        select: {
          checklists: true,
          dueDate: true,
          list: true,
          order: true,
          priority: true,
          title: true,
        },
        user,
        where: { and: [{ project: { equals: projectId } }, { archived: { not_equals: true } }] },
      }),
    ])

    for (const list of lists.docs) {
      const newList = await payload.create({
        collection: 'lists',
        data: { color: list.color, order: list.order, project: copy.id, title: list.title },
        context,
        overrideAccess: true,
      })
      for (const task of tasks.docs.filter((x) => String(relId(x.list)) === String(list.id))) {
        await payload.create({
          collection: 'tasks',
          data: {
            checklists: (task.checklists ?? []).map((c) => ({
              items: (c.items ?? []).map((i) => ({ done: false, text: i.text })),
              title: c.title,
            })),
            dueDate: task.dueDate,
            list: newList.id,
            order: task.order,
            priority: task.priority,
            project: copy.id,
            title: task.title,
          },
          context,
          overrideAccess: true,
        })
      }
    }
    // Every board keeps one active list, even when the source had none to copy.
    if (!lists.docs.length) {
      await payload.create({
        collection: 'lists',
        data: {
          order: 'a0',
          project: copy.id,
          title: DEFAULT_LIST_TITLE[user.locale === 'en' ? 'en' : 'fa'],
        },
        context,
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

/**
 * Deletes a project for good. Access decides who may (org owner/admin, or the project's
 * creator); the collection's `beforeDelete` cascade removes its lists, cards, labels and log.
 */
export async function deleteProject(projectId: number): Promise<{ error?: string; ok?: boolean }> {
  const user = await getCurrentUser()
  if (!user || !Number.isInteger(projectId)) return { error: 'Unauthorized' }
  const payload = await getPayload({ config: configPromise })
  const { t } = await getI18n()
  try {
    await payload.delete({ collection: 'projects', id: projectId, overrideAccess: false, user })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    return {
      error: /forbidden|not allowed/i.test(message)
        ? t('project.delete.notAllowed')
        : t('common.error'),
    }
  }
  revalidatePath('/', 'layout')
  return { ok: true }
}
