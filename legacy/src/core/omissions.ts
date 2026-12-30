import type { Heading, Nodes, Parent, Root } from 'mdast'
import { visit } from 'unist-util-visit'

/**
 * Comments on the lines above a heading, to leave it out of something. Being
 * next to the heading, they survive any change to its text or level. The first
 * one is also used by other programs (e.g. Markdown All in One).
 */
export const OMIT_COMMENT = '<!-- omit from toc -->'
export const UNNUMBERED_COMMENT = '<!-- momark: no number -->'

declare module 'mdast' {
  interface HeadingData {
    omitFromToc?: boolean
    unnumbered?: boolean
  }
}

const FLAGS = [
  { name: 'omitFromToc', pattern: /^<!--\s*omit (?:from|in) toc\s*-->$/i, comment: OMIT_COMMENT },
  { name: 'unnumbered', pattern: /^<!--\s*momark:\s*no number\s*-->$/i, comment: UNNUMBERED_COMMENT },
] as const

const flagOf = (node: Nodes | undefined) =>
  node?.type === 'html' ? FLAGS.find(({ pattern }) => pattern.test(node.value.trim())) : undefined

/** The comments of a heading, as lines to write above it. */
export const headingComments = ({ data }: Heading) =>
  FLAGS.filter(({ name }) => data?.[name])
    .map(({ comment }) => `${comment}\n`)
    .join('')

/**
 * Remark plugin: replace the comments, above or at the end of a heading, by
 * flags on it. STRINGIFY_OPTIONS writes them back.
 */
export function remarkOmissions() {
  return (tree: Root) =>
    visit(tree, (node) => {
      if (node.type === 'heading') foldTrailing(node)
      else if ('children' in node) foldAbove(node)
    })
}

function foldAbove(parent: Parent) {
  const kept: Parent['children'] = []
  for (const node of parent.children) {
    if (node.type === 'heading') {
      // Comments right above each other, together with the first of them.
      for (let flag = flagOf(kept.at(-1)); flag; flag = flagOf(kept.at(-1))) {
        const comment = kept.pop()!
        node.data = { ...node.data, [flag.name]: true }
        if (comment.position && node.position) {
          node.position = { start: comment.position.start, end: node.position.end }
        }
      }
    }
    kept.push(node)
  }
  parent.children = kept
}

function foldTrailing(heading: Heading) {
  for (let flag = flagOf(heading.children.at(-1)); flag; flag = flagOf(heading.children.at(-1))) {
    heading.children.pop()
    heading.data = { ...heading.data, [flag.name]: true }
    const last = heading.children.at(-1)
    if (last?.type === 'text') last.value = last.value.trimEnd()
  }
}
