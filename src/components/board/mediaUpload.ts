/** A file on a card or a comment: `name` is its display name, `file` the stored filename. */
export type Attachment = {
  createdAt?: null | string
  file: string
  id: number
  mimeType: null | string
  name: string
  url: null | string
}

/** "report.final.pdf" → "report.final"; names without an extension stay as they are. */
export const baseName = (filename: string) => filename.replace(/\.[^./\\]{1,8}$/, '') || filename

/**
 * Uploads one file to the media library. Pasted screenshots arrive as "image.png": they are stored
 * under a dated name and come back with `pasted: true` (the caller asks for a real name).
 */
export const uploadMedia = async (
  file: File,
  pastedName: string,
  failed: (name: string) => string, // eslint-disable-line no-unused-vars
): Promise<{ attachment: Attachment; pasted: boolean }> => {
  const pasted = !file.name || file.name === 'image.png'
  const name = pasted ? `paste-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png` : file.name
  const form = new FormData()
  form.append('file', file, name)
  form.append('_payload', JSON.stringify({ alt: name }))
  const res = await fetch('/api/media', { body: form, credentials: 'include', method: 'POST' })
  const body = (await res.json().catch(() => ({}))) as { doc?: Record<string, unknown> }
  if (!res.ok || !body.doc) throw new Error(failed(name))
  const doc = body.doc
  return {
    attachment: {
      createdAt: (doc.createdAt as string) ?? null,
      file: (doc.filename as string) ?? name,
      id: doc.id as number,
      mimeType: (doc.mimeType as string) ?? null,
      name: pasted ? pastedName : baseName(file.name),
      url: (doc.url as string) ?? null,
    },
    pasted,
  }
}
