import configPromise from '@payload-config'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { relId } from '@/access/taskban/roles'

import { pageContext } from '../../session'
import { OpenCard } from './OpenCard'

/**
 * A task's own link: /task/652 (and /task/652#comment-3 for one comment). Resolves the task as the
 * signed-in user (404 when they cannot see it) and opens it on its project's board.
 */
export default async function TaskLinkPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id < 1) notFound()
  const { user } = await pageContext()
  const payload = await getPayload({ config: configPromise })
  const task = await payload
    .findByID({ collection: 'tasks', id, depth: 0, overrideAccess: false, select: { project: true }, user })
    .catch(() => null)
  const project = task ? relId(task.project) : null
  if (project === null) notFound()
  return <OpenCard href={`/projects/${project}?card=${id}`} />
}
