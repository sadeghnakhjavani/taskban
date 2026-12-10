export type MindMapNodeData = {
  children: MindMapNodeData[]
  data: Record<string, unknown> & { text: string }
}

/** What `mindmaps.data` holds. `theme: null` follows the app's light/dark theme. */
export type MindMapDoc = {
  layout: string
  root: MindMapNodeData
  theme: null | string
}

/** The stored map, or a fresh one named after the title (maps created before the editor existed). */
export function mindmapDoc(data: unknown, title: string): MindMapDoc {
  const doc = (data ?? {}) as Partial<MindMapDoc>
  return {
    layout: typeof doc.layout === 'string' ? doc.layout : 'mindMap',
    root: doc.root?.data ? doc.root : { children: [], data: { text: title } },
    theme: typeof doc.theme === 'string' ? doc.theme : null,
  }
}
