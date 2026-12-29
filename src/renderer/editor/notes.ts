import type { Node } from '@milkdown/kit/prose/model'
import { Plugin, PluginKey, Selection, TextSelection } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { t } from '../i18n'
import { flushSelection } from './selection'

const REFERENCE = 'sup[data-type="footnote_reference"]'
const DEFINITION = 'dl[data-type="footnote_definition"]'
/** Copies of the notes of the chapters, in the list at the end. */
export const CHAPTER_NOTES = '.chapter-notes'

const key = new PluginKey<DecorationSet>('momarkNotes')

/**
 * Notes of the document and of its chapters are numbered and listed together.
 * Each stays in its own file with its own name: the numbers are only drawn, by
 * document.css, and the notes of the chapters are shown again at the end.
 */
export const noteNumbers = $prose(
  () =>
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, notes) => (tr.getMeta(key) as DecorationSet | undefined) ?? notes.map(tr.mapping, tr.doc),
      },
      props: { decorations: (state) => key.getState(state) },
    }),
)

interface Note {
  number: number
  label: string
  /** The chapter it comes from, or null for the document itself. */
  chapter: HTMLElement | null
  definition: HTMLElement | null
}

/** All notes, in the order in which the text refers to them. */
function readNotes(root: Element): Note[] {
  const notes: Note[] = []
  const byOwner = new Map<Element, Map<string, Note>>()
  const noteOf = (element: HTMLElement) => {
    const chapter = element.closest<HTMLElement>('[data-include]')
    const owner = chapter ?? root
    const label = element.dataset.label ?? ''
    let known = byOwner.get(owner)
    if (!known) byOwner.set(owner, (known = new Map()))
    let note = known.get(label)
    if (!note) {
      note = { number: notes.length + 1, label, chapter, definition: null }
      known.set(label, note)
      notes.push(note)
    }
    return note
  }
  const all = (selector: string) =>
    [...root.querySelectorAll<HTMLElement>(selector)].filter((element) => !element.closest(CHAPTER_NOTES))

  const references = all(REFERENCE)
  // Those inside other notes come after the ones in the text.
  for (const inNote of [false, true]) {
    for (const element of references) {
      if (Boolean(element.closest(DEFINITION)) === inNote) noteOf(element)
    }
  }
  for (const element of all(DEFINITION)) noteOf(element).definition ??= element

  // Chapters are not the editor's: their numbers can be set right away.
  for (const element of references) {
    if (!element.closest('.chapter')) continue
    const { number, definition } = noteOf(element)
    element.dataset.note = String(number)
    element.title = definition?.querySelector('dd')?.textContent?.trim() ?? ''
  }
  return notes
}

/**
 * Whether a click there goes back to the text: on the number of a note in the
 * list, or anywhere on one of a chapter, which is not written here.
 */
export const leadsToText = (element: Element) =>
  element.matches(`${DEFINITION}, ${DEFINITION} > dt, ${CHAPTER_NOTES} *`) && !element.closest('a')

const numberOf = (element: HTMLElement) => element.dataset.note ?? element.dataset.label

/** Go from a number in the text to its note, and from a note to the text. */
export function followNote(view: EditorView, clicked: Element): boolean {
  const reference = clicked.closest<HTMLElement>(REFERENCE)
  const definition = leadsToText(clicked) ? clicked.closest<HTMLElement>(DEFINITION) : null
  const from = reference ?? definition
  if (!from) return false
  const target = [...view.dom.querySelectorAll<HTMLElement>(reference ? DEFINITION : REFERENCE)].find(
    // The notes inside chapters are hidden: their copies are in the list.
    (element) => numberOf(element) === numberOf(from) && !element.matches('.chapter-body dl, dl sup'),
  )
  if (!target) return true

  // The cursor goes along, where it can: at the end of the note, or after the number.
  if (!target.closest(`.chapter, ${CHAPTER_NOTES}`)) {
    const { doc, tr } = view.state
    const at = view.posAtDOM(target.querySelector('dd') ?? target, 0)
    const selection = reference
      ? Selection.near(doc.resolve(doc.resolve(at).end(1)), -1)
      : TextSelection.create(doc, at + 1)
    view.dispatch(tr.setSelection(selection))
    view.focus()
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  // Drawn by the browser alone: the editor would undo a change to the element.
  const colour = getComputedStyle(view.dom).getPropertyValue('--accent-soft')
  target.animate([{ backgroundColor: colour }, { backgroundColor: colour, offset: 0.5 }, {}], 1600)
  return true
}

function copyNote({ number, chapter, definition }: Note): HTMLElement {
  const copy = definition!.cloneNode(true) as HTMLElement
  copy.dataset.note = String(number)
  // As in the chapter itself, for its links and the right-click menu.
  copy.dataset.include = chapter!.dataset.include
  copy.dataset.from = chapter!.dataset.from
  copy.title = t('noteHint')
  return copy
}

/** Notes of chapters that go in the same place of the list. */
function listWidget(pos: number, notes: Note[]): Decoration {
  const copies = notes.map(copyNote)
  const content = copies.map((copy) => copy.outerHTML).join('')
  const create = () => {
    const list = document.createElement('div')
    list.className = CHAPTER_NOTES.slice(1)
    list.append(...copies.map((copy) => copy.cloneNode(true)))
    return list
  }
  return Decoration.widget(pos, create, {
    side: -1,
    key: content,
    content,
    ignoreSelection: true,
    stopEvent: (event: Event) => event.type === 'mousedown',
  })
}

/** Where the list at the end begins, and each note of the document in it. */
function readList(doc: Node): { end: number; own: { pos: number; label: string }[] } {
  let end = doc.content.size
  let index = doc.childCount - 1
  const last = doc.lastChild
  if (last?.type.name === 'paragraph' && !last.content.size && doc.childCount > 1) {
    end -= last.nodeSize
    index--
  }
  const own: { pos: number; label: string }[] = []
  let pos = end
  for (; index >= 0 && doc.child(index).type.name === 'footnote_definition'; index--) {
    pos -= doc.child(index).nodeSize
    own.unshift({ pos, label: doc.child(index).attrs.label })
  }
  return { end, own }
}

/** Number and list the notes. Returns whether anything changed. */
export function showNotes(view: EditorView): boolean {
  const notes = readNotes(view.dom)
  const numbers = new Map(notes.filter(({ chapter }) => !chapter).map(({ label, number }) => [label, number]))

  flushSelection(view)
  const { state } = view
  const current = key.getState(state)
  if (!current) return false
  const wanted: Decoration[] = []
  state.doc.descendants((node, pos) => {
    if (!node.type.name.startsWith('footnote_')) return
    const number = String(numbers.get(node.attrs.label) ?? node.attrs.label)
    // The usual case: a document whose notes are already in order.
    if (number === node.attrs.label) return
    wanted.push(Decoration.node(pos, pos + node.nodeSize, { 'data-note': number }, { content: number }))
  })

  const { end, own } = readList(state.doc)
  const slots = new Map<number, Note[]>()
  for (const note of notes) {
    if (!note.chapter || !note.definition) continue
    const pos = own.find(({ label }) => (numbers.get(label) ?? 0) > note.number)?.pos ?? end
    slots.set(pos, [...(slots.get(pos) ?? []), note])
  }
  for (const [pos, slot] of slots) wanted.push(listWidget(pos, slot))

  const describe = (list: Decoration[]) =>
    list
      .map(({ from, to, spec }) => `${from} ${to} ${spec.content}`)
      .sort()
      .join('\n')
  if (describe(wanted) === describe(current.find())) return false
  view.dispatch(state.tr.setMeta(key, DecorationSet.create(state.doc, wanted)))
  return true
}
