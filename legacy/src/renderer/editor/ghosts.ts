import type { Mark, Node, ResolvedPos } from '@milkdown/kit/prose/model'
import { Plugin } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'

/**
 * Show the Markdown characters that formatting replaced, where the cursor is.
 *
 * Only for what leaves no symbol of its own: a list keeps its bullet and a quote
 * its bar, but the "#" of a heading would just vanish.
 *
 * They are attributes, drawn by document.css outside the text flow: nothing may
 * move when they come and go.
 */
export const ghosts = $prose(
  () =>
    new Plugin({
      props: {
        decorations: ({ doc, selection }) => {
          const { $head } = selection
          const block = $head.parent
          if (!block.isTextblock) return null
          const ghost = blockGhost(block)
          const around = ghost
            ? [Decoration.node($head.before(), $head.after(), { 'data-ghost': ghost })]
            : []
          return DecorationSet.create(doc, [...around, ...inlineGhosts($head)])
        },
      },
    }),
)

function blockGhost({ type, attrs }: Node): string | null {
  if (type.name === 'heading') return `${'#'.repeat(attrs.level)} `
  if (type.name === 'code_block') return `\`\`\`${[attrs.language, attrs.meta].filter(Boolean).join(' ')}`
  return null
}

/** What is written before and after formatted text. */
function markGhost({ type, attrs }: Mark, text: string): [string, string] | null {
  const marker: string = attrs.marker || '*'
  switch (type.name) {
    case 'strong':
      return [marker.repeat(2), marker.repeat(2)]
    case 'emphasis':
      return [marker, marker]
    case 'strike_through':
      return ['~~', '~~']
    case 'underline':
      return [`<${attrs.tag}>`, `</${attrs.tag}>`]
    case 'inlineCode':
      return ['`', '`']
    case 'link':
      // An address that is its own text hides nothing.
      return text === attrs.href ? null : ['[', `](${attrs.href})`]
    default:
      return null
  }
}

interface Child {
  node: Node
  from: number
  to: number
}

function inlineGhosts($head: ResolvedPos): Decoration[] {
  const head = $head.pos
  const children: Child[] = []
  $head.parent.forEach((node, offset) => {
    const from = $head.start() + offset
    children.push({ node, from, to: from + node.nodeSize })
  })

  // Every run of text around the cursor that shares a format.
  const runs: { first: number; last: number; ghost: [string, string] }[] = []
  children.forEach(({ node }, first) => {
    for (const mark of node.marks) {
      const continues = (at: number) => Boolean(children[at] && mark.isInSet(children[at].node.marks))
      if (continues(first - 1)) continue
      let last = first
      while (continues(last + 1)) last++
      if (head < children[first]!.from || head > children[last]!.to) continue
      const text = children.slice(first, last + 1).map((child) => child.node.textContent)
      const ghost = markGhost(mark, text.join(''))
      if (ghost) runs.push({ first, last, ghost })
    }
  })

  // The longer runs go around the shorter ones.
  runs.sort((a, b) => b.last - b.first - (a.last - a.first))
  const opening = new Map<number, string>()
  const closing = new Map<number, string>()
  for (const { first, last, ghost } of runs) {
    opening.set(first, (opening.get(first) ?? '') + ghost[0])
    closing.set(last, ghost[1] + (closing.get(last) ?? ''))
  }
  return children.flatMap(({ node, from, to }, i) => {
    const before = opening.get(i)
    const after = closing.get(i)
    if (!node.isText || (!before && !after)) return []
    const attrs: Record<string, string> = { nodeName: 'span' }
    if (before) attrs['data-ghost-before'] = before
    if (after) attrs['data-ghost-after'] = after
    return [Decoration.inline(from, to, attrs)]
  })
}
