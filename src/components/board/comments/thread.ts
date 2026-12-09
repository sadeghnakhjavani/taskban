/** Replies are indented at most this many steps, so a long exchange keeps its width. */
export const MAX_REPLY_DEPTH = 3

/**
 * Orders comments (given oldest first) as threads: each one is followed by its replies, and theirs.
 * A reply whose parent is gone starts a thread of its own.
 */
export const threadComments = <T extends { id: number; parentId: null | number }>(comments: T[]) => {
  const ids = new Set(comments.map((c) => c.id))
  const replies = new Map<null | number, T[]>()
  for (const c of comments) {
    const key = c.parentId !== null && ids.has(c.parentId) ? c.parentId : null
    replies.set(key, [...(replies.get(key) ?? []), c])
  }
  const out: { comment: T; depth: number }[] = []
  const walk = (parent: null | number, depth: number) => {
    for (const comment of replies.get(parent) ?? []) {
      out.push({ comment, depth: Math.min(depth, MAX_REPLY_DEPTH) })
      walk(comment.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}
