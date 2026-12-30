import type { Html, Node, Parent, PhrasingContent, Root } from 'mdast'
import type { Handle } from 'mdast-util-to-markdown'
import { visit } from 'unist-util-visit'

/**
 * Markdown has no underline: the documentation of GitHub uses <ins>, and other
 * programs show it too. <u> is read as well, though GitHub ignores it.
 */
export interface Underline extends Parent {
  type: 'underline'
  children: PhrasingContent[]
  /** The tag it was written with. */
  tag: 'ins' | 'u'
}

declare module 'mdast' {
  interface PhrasingContentMap {
    underline: Underline
  }
  interface RootContentMap {
    underline: Underline
  }
}

const readTag = (node: Node) => (node.type === 'html' ? /^<(\/?)(ins|u)>$/i.exec((node as Html).value) : null)

/** Remark plugin: what is between the tags becomes the content of a node. */
export function remarkUnderline() {
  return (tree: Root) =>
    visit(tree, (node) => {
      if ('children' in node && node.children.some(readTag)) node.children = fold(node.children as never) as never
    })
}

function fold(children: PhrasingContent[]): PhrasingContent[] {
  const out: PhrasingContent[] = []
  for (const child of children) {
    const [, closes, name] = readTag(child) ?? []
    const tag = name?.toLowerCase()
    const start = closes ? out.findLastIndex((node) => readTag(node)?.[2]?.toLowerCase() === tag && !readTag(node)![1]) : -1
    if (start < 0) {
      out.push(child)
      continue
    }
    const [open, ...inside] = out.splice(start)
    const position = open!.position && child.position && { start: open!.position.start, end: child.position.end }
    if (inside.length) out.push({ type: 'underline', tag: tag as Underline['tag'], children: inside, position })
  }
  return out
}

export const writeUnderline: Handle & { peek: () => string } = Object.assign(
  ((node: Underline, _parent, state, info) => {
    const tracker = state.createTracker(info)
    let value = tracker.move(`<${node.tag}>`)
    value += tracker.move(state.containerPhrasing(node as never, { ...tracker.current(), before: '>', after: '<' }))
    return value + tracker.move(`</${node.tag}>`)
  }) as Handle,
  { peek: () => '<' },
)
