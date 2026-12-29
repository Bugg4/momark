import type { Node, Schema } from '@milkdown/kit/prose/model'
import { type EditorState, TextSelection, type Transaction } from '@milkdown/kit/prose/state'

const REFERENCE = 'footnote_reference'
const DEFINITION = 'footnote_definition'

interface Place {
  node: Node
  pos: number
}

function find(doc: Node, type: string, label?: string): Place[] {
  const found: Place[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === type && (label === undefined || node.attrs.label === label)) found.push({ node, pos })
  })
  return found
}

/** The text of a note, one line for each paragraph. */
export function noteText(doc: Node, label: string): string {
  const definition = find(doc, DEFINITION, label)[0]?.node
  return definition ? definition.textBetween(0, definition.content.size, '\n') : ''
}

const paragraphs = (schema: Schema, text: string) =>
  text.split('\n').map((line) => schema.nodes.paragraph!.create(null, line.trim() ? schema.text(line.trim()) : null))

/** Notes go where there is text, but not in code, nor in other notes. */
export function canAddNote({ selection }: EditorState) {
  const { $to } = selection
  if (!(selection instanceof TextSelection) || !$to.parent.isTextblock || $to.parent.type.spec.code) return false
  return $to.node(1).type.name !== DEFINITION
}

/** Put a reference after the selection, and its text with the other notes at the end. */
export function addNote(state: EditorState, text: string): Transaction {
  const { doc, schema, selection, tr } = state
  const { from, to, $to } = selection
  // Right after the last word, not after a space that was selected with it.
  const selected = $to.parent.textBetween(Math.max(0, $to.parentOffset - (to - from)), $to.parentOffset, null, ' ')
  const at = to - (selected.length - selected.trimEnd().length)

  const labels = new Set([...find(doc, REFERENCE), ...find(doc, DEFINITION)].map(({ node }) => String(node.attrs.label)))
  let label = 1
  while (labels.has(String(label))) label++

  const definition = schema.nodes[DEFINITION]!.create({ label: String(label) }, paragraphs(schema, text))
  tr.insert(doc.content.size, definition).insert(at, schema.nodes[REFERENCE]!.create({ label: String(label) }))
  const steps = tr.steps.length
  tidy(tr)
  // Notes that were above may have moved to the end.
  return tr.setSelection(TextSelection.create(tr.doc, tr.mapping.slice(steps).map(at + 1)))
}

export function changeNote(state: EditorState, label: string, text: string): Transaction {
  const { tr } = state
  const definition = find(tr.doc, DEFINITION, label)[0]
  if (!definition || text === noteText(tr.doc, label)) return tr
  const from = definition.pos + 1
  return tr.replaceWith(from, from + definition.node.content.size, paragraphs(state.schema, text))
}

export function removeNote(state: EditorState, label: string): Transaction {
  const { tr } = state
  const places = [...find(tr.doc, REFERENCE, label), ...find(tr.doc, DEFINITION, label)].sort((a, b) => b.pos - a.pos)
  for (const { node, pos } of places) tr.delete(pos, pos + node.nodeSize)
  tidy(tr)
  return tr
}

/** Number the notes, and gather their texts at the end of the document in the same order. */
function tidy(tr: Transaction) {
  renumber(tr)
  const order = new Map<string, number>()
  for (const { node } of find(tr.doc, REFERENCE)) {
    if (!order.has(node.attrs.label)) order.set(node.attrs.label, order.size)
  }
  const rank = ({ node }: Place) => order.get(node.attrs.label) ?? order.size
  const definitions = find(tr.doc, DEFINITION).filter(({ pos }) => tr.doc.resolve(pos).depth === 0)
  const sorted = [...definitions].sort((a, b) => rank(a) - rank(b))

  // The empty line that is always kept at the end stays there.
  const { lastChild } = tr.doc
  const hasEmptyLine = lastChild?.type.name === 'paragraph' && !lastChild.content.size && tr.doc.childCount > 1
  const end = tr.doc.content.size - (hasEmptyLine ? lastChild.nodeSize : 0)
  const total = definitions.reduce((size, { node }) => size + node.nodeSize, 0)
  const isTidy = definitions.every((place, i) => place === sorted[i]) && definitions[0]?.pos === end - total
  if (!definitions.length || isTidy) return

  tr.insert(end, sorted.map(({ node }) => node))
  for (const { node, pos } of definitions.reverse()) tr.delete(pos, pos + node.nodeSize)
}

/** Notes with a number count from 1 in the order of the text; other names are left alone. */
function renumber(tr: Transaction) {
  const isNumber = ({ node }: Place) => /^\d+$/.test(node.attrs.label)
  const references = find(tr.doc, REFERENCE).filter(isNumber)
  const definitions = find(tr.doc, DEFINITION).filter(isNumber)
  const numbers = new Map<string, string>()
  for (const { node } of [...references, ...definitions]) {
    if (!numbers.has(node.attrs.label)) numbers.set(node.attrs.label, String(numbers.size + 1))
  }
  for (const { node, pos } of [...references, ...definitions]) {
    const label = numbers.get(node.attrs.label)!
    if (label !== node.attrs.label) tr.setNodeAttribute(pos, 'label', label)
  }
}
