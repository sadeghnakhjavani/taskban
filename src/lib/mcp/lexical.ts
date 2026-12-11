/** Plain text ⇄ the Lexical JSON in `tasks.description`, so MCP clients deal in text only. */

type Node = { children?: Node[]; text?: string; type?: string }

const BLOCKS = new Set(['paragraph', 'heading', 'listitem', 'quote', 'code'])

export const lexicalToText = (value: unknown): string => {
  const root = (value as { root?: Node } | null)?.root
  if (!root) return ''
  const out: string[] = []
  const walk = (node: Node, line: string[]): void => {
    if (node.type === 'text' && typeof node.text === 'string') line.push(node.text)
    else if (node.type === 'linebreak') line.push('\n')
    for (const child of node.children ?? []) {
      if (child.type && BLOCKS.has(child.type)) {
        const inner: string[] = []
        walk(child, inner)
        out.push((child.type === 'listitem' ? '- ' : '') + inner.join(''))
      } else walk(child, line)
    }
  }
  const loose: string[] = []
  walk(root, loose)
  if (loose.length) out.push(loose.join(''))
  return out.join('\n').trim()
}

const paragraph = (text: string) => ({
  children: text
    ? [{ detail: 0, format: 0, mode: 'normal', style: '', text, type: 'text', version: 1 }]
    : [],
  direction: null,
  format: '',
  indent: 0,
  textFormat: 0,
  type: 'paragraph',
  version: 1,
})

export const textToLexical = (text: string) => ({
  root: {
    children: text.split(/\r?\n/).map(paragraph),
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})
