import type { PayloadRequest } from 'payload'

import { relId } from './roles'

/** Everyone who can see a project: its members and the workspace owner (ids as strings). */
export const projectPeopleIds = async (req: PayloadRequest, projectId: unknown): Promise<Set<string>> => {
  const id = relId(projectId)
  const people = new Set<string>()
  if (id === null) return people
  const project = await req.payload.findByID({
    collection: 'projects',
    id,
    depth: 0,
    overrideAccess: true,
    select: { members: true, workspace: true },
    req,
    disableErrors: true,
  })
  for (const m of project?.members ?? []) people.add(String(relId(m.user)))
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
    if (ws) people.add(String(relId(ws.owner)))
  }
  return people
}

/** Keeps only ids found in `allowed`, once each. */
export const keepAllowed = (list: unknown, allowed: Set<string>): number[] =>
  [
    ...new Set(
      ((Array.isArray(list) ? list : []) as unknown[])
        .map(relId)
        .filter((id) => id !== null)
        .map(String),
    ),
  ]
    .filter((id) => allowed.has(id))
    .map(Number)
