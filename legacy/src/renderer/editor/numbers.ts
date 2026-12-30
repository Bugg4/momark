import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { flushSelection } from './selection'

const key = new PluginKey<DecorationSet>('momarkHeadingNumbers')

/**
 * Automatic numbers, as an attribute that document.css draws. They depend on the
 * imported chapters too, so they are worked out from the page (see LiveViews).
 */
export const headingNumbers = $prose(
  () =>
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, numbers) => (tr.getMeta(key) as DecorationSet | undefined) ?? numbers.map(tr.mapping, tr.doc),
      },
      props: { decorations: (state) => key.getState(state) },
    }),
)

/** Set the number of each heading of the document, in order. */
export function showNumbers(view: EditorView, numbers: string[]) {
  flushSelection(view)
  const { state } = view
  const current = key.getState(state)
  if (!current) return
  const wanted: Decoration[] = []
  let next = 0
  if (numbers.some(Boolean)) {
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading') {
        const number = numbers[next++]
        if (number) wanted.push(Decoration.node(pos, pos + node.nodeSize, { 'data-number': number }, { number }))
      }
      return !node.isTextblock
    })
  }
  // Editing moves the numbers along: compare with where they are now.
  const place = ({ from, to, spec }: Decoration) => `${from} ${to} ${spec.number}`
  const now = current.find().map(place)
  if (wanted.length === now.length && wanted.every((number, i) => place(number) === now[i])) return
  view.dispatch(state.tr.setMeta(key, DecorationSet.create(state.doc, wanted)))
}
