/**
 * Comment text for «New for me»: the row already says who mentioned me, so my own `@name` at the
 * start or the end goes. Inside a sentence it stays as plain text, or the sentence would break.
 * `others` are the other people mentioned: a longer name that begins with mine is not mine.
 */
export const withoutOwnMention = (text: string, me: string, others: string[]) => {
  const tag = `@${me}`
  const longer = others.filter((name) => name.length > me.length && name.startsWith(me))
  let rest = text.trim()
  while (rest.startsWith(tag) && !longer.some((name) => rest.startsWith(`@${name}`)))
    rest = rest.slice(tag.length).replace(/^[\s،,:؛]+/, '')
  while (rest.endsWith(tag)) rest = rest.slice(0, -tag.length).trimEnd()
  return rest
}
