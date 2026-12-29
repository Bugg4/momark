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

/** Notes go where there is text, but code is only code. */
export const canAddNote = ({ selection }: EditorState) =>
  selection instanceof TextSelection && selection.$to.parent.isTextblock && !selection.$to.parent.type.spec.code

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
  const last = find(doc, DEFINITION).filter(({ pos }) => doc.resolve(pos).depth === 0).at(-1)
  let end = doc.content.size
  // Before the empty line that is always kept at the end.
  if (last) end = last.pos + last.node.nodeSize
  else if (doc.lastChild?.type.name === 'paragraph' && !doc.lastChild.content.size && at < end - 1) {
    end -= doc.lastChild.nodeSize
  }
  tr.insert(end, definition).insert(at, schema.nodes[REFERENCE]!.create({ label: String(label) }))
  renumber(tr)
  return tr.setSelection(TextSelection.create(tr.doc, at + 1))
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
  renumber(tr)
  return tr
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
