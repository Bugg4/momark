import type { Node } from '@milkdown/kit/prose/model'
import { Selection, TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import type { Place } from '../../core/places'
import type { Position } from '../../shared/api'

/** How long the page may still change by itself: chapters and pictures arrive later. */
const SETTLING = 3000

interface Block {
  node: Node
  pos: number
}

/** An empty line between blocks, which Markdown does not have. */
const isEmptyLine = (node: Node, parent: Node | null) =>
  node.type.name === 'paragraph' && !node.content.size && parent?.type.name === 'doc'

/** The blocks that core/places.ts counts in the source. */
function readBlocks(doc: Node): Block[] {
  const blocks: Block[] = []
  doc.descendants((node, pos, parent) => {
    const counts = node.isTextblock ? !isEmptyLine(node, parent) : ['include', 'toc'].includes(node.type.name)
    if (counts) blocks.push({ node, pos })
    return !node.isTextblock
  })
  return blocks
}

function toPlace(doc: Node, at: number): Place {
  const blocks = readBlocks(doc)
  const $at = doc.resolve(at)
  const block = blocks.findIndex(({ node, pos }) => at >= pos && at <= pos + node.nodeSize - (node.isTextblock ? 1 : 0))
  if (block < 0 || ($at.depth === 1 && isEmptyLine($at.parent, doc))) {
    const next = blocks.findIndex(({ pos }) => pos >= at)
    return next < 0 ? { block: blocks.length, offset: 0 } : { block: next, offset: 0, before: true }
  }
  let offset = 0
  const { node, pos } = blocks[block]!
  node.forEach((child, start) => {
    if (child.isText) offset += Math.max(0, Math.min(child.nodeSize, at - pos - 1 - start))
  })
  return { block, offset }
}

function fromPlace(doc: Node, place: Place): number {
  const blocks = readBlocks(doc)
  const block = blocks[place.block]
  if (!block) return doc.content.size
  if (place.before) return Math.max(0, block.pos - 1)
  if (!block.node.isTextblock) return block.pos
  let left = place.offset
  let inside = 0
  block.node.forEach((child, start) => {
    if (!child.isText || (left <= 0 && place.offset > 0)) return
    if (place.offset > 0 || !inside) inside = start + Math.min(left, child.nodeSize)
    left -= child.nodeSize
  })
  return block.pos + 1 + inside
}

export function getPosition(view: EditorView, page: HTMLElement): Position {
  const { doc, selection } = view.state
  const box = page.getBoundingClientRect()
  const topOf = (at: number) => view.coordsAtPos(at).top - box.top
  let anchor = selection.head
  if (topOf(anchor) < 0 || topOf(anchor) >= box.height) {
    const left = view.dom.getBoundingClientRect().left + view.dom.clientWidth / 2
    anchor = view.posAtCoords({ left, top: box.top + 12 })?.pos ?? 0
  }
  return { cursor: toPlace(doc, selection.head), anchor: toPlace(doc, anchor), top: topOf(anchor) }
}

/** Returns a function that stops keeping the position. */
export function restorePosition(view: EditorView, page: HTMLElement, { cursor, anchor, top }: Position) {
  const { doc, tr } = view.state
  const $cursor = doc.resolve(fromPlace(doc, cursor))
  // Not a chapter itself: typing would replace it.
  const selection = $cursor.parent.isTextblock
    ? TextSelection.create(doc, $cursor.pos)
    : (Selection.findFrom($cursor, cursor.block >= readBlocks(doc).length ? -1 : 1, true) ??
      Selection.findFrom($cursor, -1, true))
  if (selection) view.dispatch(tr.setSelection(selection))

  const align = () => {
    const at = Math.min(fromPlace(view.state.doc, anchor), view.state.doc.content.size)
    page.scrollTop += view.coordsAtPos(at).top - page.getBoundingClientRect().top - top
  }
  align()

  // Until the user does something, stay there while the rest of the page fills in.
  const observer = new ResizeObserver(align)
  const events = ['wheel', 'pointerdown', 'keydown'] as const
  const stop = () => {
    observer.disconnect()
    clearTimeout(timer)
    for (const name of events) window.removeEventListener(name, stop, true)
  }
  const timer = setTimeout(stop, SETTLING)
  observer.observe(view.dom)
  for (const name of events) window.addEventListener(name, stop, { capture: true, passive: true })
  return stop
}
