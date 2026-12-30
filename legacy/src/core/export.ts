import GithubSlugger from 'github-slugger'
import type { FootnoteDefinition, Heading, Image, ImageReference, List, Parent, Root, RootContent } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { SKIP, visit } from 'unist-util-visit'
import type { Include, Toc } from './directives'
import { splitFrontMatter } from './frontmatter'
import { type Numbering, numberHeadings } from './numbering'
import { figureLabel, headingText, parseMarkdown } from './parse'
import { encodeUrl, isExternal, pathKey, relativeFrom, resolveFrom } from './paths'
import { DEFAULT_SETTINGS, readSettings, writeSettings } from './settings'
import { STRINGIFY_OPTIONS } from './style'
import { selectEntries, type TocItem, type TocOptions } from './toc'

export interface ExportProblem {
  url: string
  reason: 'missing' | 'loop'
}

type ReadFile = (path: string) => Promise<string | null>

const writer = unified().use(remarkGfm).use(remarkStringify, STRINGIFY_OPTIONS)

/** Merge a document and everything it includes into one standard Markdown file. */
export async function exportSingleFile(
  markdown: string,
  sourcePath: string,
  targetPath: string,
  read: ReadFile,
  tocTitle = 'Contents',
): Promise<{ markdown: string; problems: ExportProblem[] }> {
  const { frontMatter, body } = splitFrontMatter(markdown)
  const problems: ExportProblem[] = []
  const usedIds = new Set<string>()

  async function load(text: string, path: string, chain: string[], isMain: boolean): Promise<Root> {
    const tree = parseMarkdown(text)
    if (!isMain) dropTocs(tree)
    rebaseUrls(tree, path, targetPath)
    renameClashingIds(tree, usedIds)
    await expand(tree, path, chain)
    return tree
  }

  async function expand(tree: Root, path: string, chain: string[]) {
    const out: RootContent[] = []
    for (const child of tree.children) {
      if (child.type === 'include') out.push(...(await loadInclude(child, path, chain)))
      else out.push(child)
    }
    tree.children = out
  }

  async function loadInclude(node: Include, path: string, chain: string[]): Promise<RootContent[]> {
    const file = resolveFrom(path, node.url)
    const loop = file !== null && chain.includes(pathKey(file))
    const text = file === null || loop ? null : await read(file)
    if (file === null || text === null) {
      problems.push({ url: node.url, reason: loop ? 'loop' : 'missing' })
      const url = file ? encodeUrl(relativeFrom(targetPath, file)) : node.url
      const link = { type: 'link' as const, url, children: [{ type: 'text' as const, value: node.label }] }
      return [{ type: 'paragraph', children: [link] }]
    }
    return (await load(splitFrontMatter(text).body, file, [...chain, pathKey(file)], false)).children
  }

  const tree = await load(body, sourcePath, [pathKey(sourcePath)], true)
  gatherNotes(tree)
  // Numbers and contents become text, so the settings must go: numbers would
  // appear twice.
  const { toc, numbering } = readSettings(frontMatter)
  if (numbering) writeNumbers(tree, numbering)
  fillTocs(tree, toc, tocTitle)
  return { markdown: writeSettings(frontMatter, DEFAULT_SETTINGS) + writer.stringify(tree), problems }
}

function dropTocs(tree: Root) {
  visit(tree, 'toc', (_node, index, parent) => {
    parent!.children.splice(index!, 1)
    return index
  })
}

function rebaseUrls(tree: Root, fromPath: string, targetPath: string) {
  visit(tree, (node) => {
    if (node.type !== 'link' && node.type !== 'image' && node.type !== 'definition') return
    if (isExternal(node.url)) return
    const file = resolveFrom(fromPath, node.url)
    if (file) node.url = encodeUrl(relativeFrom(targetPath, file)) + (/[?#].*$/.exec(node.url)?.[0] ?? '')
  })
}

/** Two chapters may both define footnote [^1]; once merged they must differ. */
function renameClashingIds(tree: Root, used: Set<string>) {
  const renamed = new Map<string, string>()
  visit(tree, (node) => {
    if (node.type !== 'footnoteDefinition' && node.type !== 'definition') return
    const kind = node.type === 'definition' ? 'link:' : 'note:'
    let id = node.identifier
    for (let n = 2; used.has(kind + id); n++) id = `${node.identifier}-${n}`
    used.add(kind + id)
    if (id !== node.identifier) renamed.set(kind + node.identifier, id)
  })
  if (!renamed.size) return
  visit(tree, (node) => {
    const isNote = node.type === 'footnoteDefinition' || node.type === 'footnoteReference'
    const isLink = node.type === 'definition' || node.type === 'linkReference' || node.type === 'imageReference'
    if (!isNote && !isLink) return
    const id = renamed.get((isNote ? 'note:' : 'link:') + node.identifier)
    if (!id) return
    node.identifier = id
    node.label = id
    if ('referenceType' in node) node.referenceType = 'full'
  })
}

/** Number all notes in the order of the text, and list them at the end. */
function gatherNotes(tree: Root) {
  const definitions: FootnoteDefinition[] = []
  visit(tree, 'footnoteDefinition', (node, index, parent) => {
    definitions.push(node)
    parent!.children.splice(index!, 1)
    return [SKIP, index!]
  })
  if (!definitions.length) return
  tree.children.push(...definitions)

  // The text comes first, then the notes themselves, which may refer to others.
  const numbers = new Map<string, number>()
  const add = (id: string) => numbers.get(id) ?? numbers.set(id, numbers.size + 1).size
  visit(tree, 'footnoteReference', (node) => void add(node.identifier))
  for (const { identifier } of definitions) add(identifier)
  visit(tree, (node) => {
    if (node.type !== 'footnoteDefinition' && node.type !== 'footnoteReference') return
    node.identifier = node.label = String(numbers.get(node.identifier))
  })
  const isNote = (node: RootContent) => node.type === 'footnoteDefinition'
  definitions.sort((a, b) => Number(a.identifier) - Number(b.identifier))
  tree.children = [...tree.children.filter((node) => !isNote(node)), ...definitions]
}

function writeNumbers(tree: Root, numbering: Numbering) {
  const headings: Heading[] = []
  visit(tree, 'heading', (node) => void headings.push(node))
  const slugs = () => {
    const slugger = new GithubSlugger()
    return headings.map((node) => slugger.slug(headingText(node)))
  }
  const before = slugs()
  numberHeadings(headings.map(({ depth, data }) => (data?.unnumbered ? null : depth)), numbering).forEach((number, i) => {
    if (number) headings[i]!.children.unshift({ type: 'text', value: `${number} ` })
  })
  // The address of a heading comes from its text: update the links to it.
  const after = slugs()
  const moved = new Map(before.map((slug, i) => [`#${slug}`, `#${after[i]}`]))
  visit(tree, (node) => {
    if (node.type !== 'link' && node.type !== 'definition') return
    node.url = moved.get(node.url) ?? node.url
  })
}

type Target = TocItem & { id: string; node: RootContent; parent: Parent }

function fillTocs(tree: Root, options: TocOptions, title: string) {
  const tocs: { node: Toc; parent: Parent }[] = []
  const targets: Target[] = []
  const slugger = new GithubSlugger()
  visit(tree, (node, _index, parent) => {
    if (!parent) return
    if (node.type === 'heading') {
      const text = headingText(node)
      const omitted = node.data?.omitFromToc ?? false
      targets.push({ kind: 'heading', text, depth: node.depth, omitted, id: slugger.slug(text), node, parent })
    } else if (node.type === 'image' || node.type === 'imageReference') {
      targets.push({ kind: 'figure', text: figureLabel(node), id: '', node, parent })
    } else if (node.type === 'toc') {
      tocs.push({ node, parent })
      // Only gets a heading, and so an address, when it is listed.
      const id = options.includeSelf ? slugger.slug(title) : ''
      targets.push({ kind: 'contents', text: title, id, node, parent })
    }
  })
  if (!tocs.length) return

  const entries = selectEntries(targets, options)
  for (const { kind, item } of entries) {
    if (kind === 'figure') item.id = addAnchor(item.node as Image | ImageReference, item.parent, slugger)
  }
  const links = entries.map(({ depth, text, item }) => ({ depth, text, slug: item.id }))
  for (const { node, parent } of tocs) {
    const self = entries.find((entry) => entry.item.node === node)
    const blocks: RootContent[] = links.length ? [tocList(links)] : []
    if (self) {
      const depth = self.depth as 1 | 2 | 3 | 4 | 5 | 6
      blocks.unshift({ type: 'heading', depth, children: [{ type: 'text', value: title }] })
    }
    parent.children.splice(parent.children.indexOf(node), 1, ...blocks)
  }
}

/** Markdown has no address for a picture: put an empty element with an id before it. */
function addAnchor(node: Image | ImageReference, parent: Parent, slugger: GithubSlugger): string {
  const id = slugger.slug(`figure ${figureLabel(node)}`)
  const anchor = { type: 'html' as const, value: `<span id="${id}"></span>` }
  parent.children.splice(parent.children.indexOf(node), 0, anchor)
  return id
}

function tocList(headings: { depth: number; text: string; slug: string }[]): List {
  const root: List = { type: 'list', ordered: false, spread: false, children: [] }
  const stack = [{ depth: 0, list: root }]
  for (const { depth, text, slug } of headings) {
    while (stack.length > 1 && stack.at(-1)!.depth > depth) stack.pop()
    let top = stack.at(-1)!
    const parentItem = top.list.children.at(-1)
    if (top.depth === 0) top.depth = depth
    else if (depth > top.depth && parentItem) {
      const list: List = { type: 'list', ordered: false, spread: false, children: [] }
      parentItem.children.push(list)
      top = { depth, list }
      stack.push(top)
    }
    const link = { type: 'link' as const, url: `#${slug}`, children: [{ type: 'text' as const, value: text }] }
    top.list.children.push({
      type: 'listItem',
      spread: false,
      children: [{ type: 'paragraph', children: [link] }],
    })
  }
  return root
}
