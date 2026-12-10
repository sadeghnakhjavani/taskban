/**
 * Whiteboard scene helpers shared by the server actions and the editor (no Excalidraw import: the
 * server never loads the editor bundle).
 */

/** The fields of an Excalidraw element the merge looks at; the rest is stored as is. */
export type SceneElement = {
  id: string
  index?: null | string
  isDeleted?: boolean
  version: number
  versionNonce: number
  [key: string]: unknown
}

export type Scene = { elements: SceneElement[] }

export const MAX_ELEMENTS = 20_000
export const MAX_SCENE_BYTES = 8 * 1024 * 1024
export const MAX_FILE_BYTES = 4 * 1024 * 1024
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'] as const

const isElement = (v: unknown): v is SceneElement => {
  if (!v || typeof v !== 'object') return false
  const e = v as Record<string, unknown>
  return (
    typeof e.id === 'string' &&
    e.id.length > 0 &&
    e.id.length <= 64 &&
    typeof e.type === 'string' &&
    Number.isFinite(e.version) &&
    Number.isFinite(e.versionNonce)
  )
}

/** Drops anything that isn't an element (an untrusted client sent it). */
export const cleanElements = (list: unknown): SceneElement[] =>
  Array.isArray(list) ? list.filter(isElement).slice(0, MAX_ELEMENTS) : []

/**
 * Excalidraw's reconcile rule: the higher `version` wins; on a tie the lower `versionNonce` wins,
 * so every peer and the server settle on the same element without coordination.
 */
export const newer = (incoming: SceneElement, current: SceneElement | undefined): boolean =>
  !current ||
  incoming.version > current.version ||
  (incoming.version === current.version && incoming.versionNonce < current.versionNonce)

const byIndex = (a: SceneElement, b: SceneElement) => {
  const x = a.index ?? ''
  const y = b.index ?? ''
  return x < y ? -1 : x > y ? 1 : 0
}

/**
 * Merges elements into the stored scene element by element. Deleted elements stay as tombstones
 * (`isDeleted`), so a late save from another editor can't bring them back.
 */
export function mergeElements(stored: SceneElement[], incoming: SceneElement[]): SceneElement[] {
  const map = new Map(stored.map((e) => [e.id, e]))
  for (const e of incoming) if (newer(e, map.get(e.id))) map.set(e.id, e)
  return [...map.values()].sort(byIndex)
}

/** The stored scene of a doc, tolerant of empty or older shapes. */
export const sceneOf = (value: unknown): Scene => ({
  elements: cleanElements((value as { elements?: unknown } | null)?.elements),
})

/** Ids of image files the scene refers to. */
export const fileIdsOf = (elements: SceneElement[]): string[] => [
  ...new Set(
    elements
      .filter((e) => e.type === 'image' && !e.isDeleted && typeof e.fileId === 'string')
      .map((e) => e.fileId as string),
  ),
]
