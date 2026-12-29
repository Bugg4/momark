import { Plugin } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { inlineCodeSchema } from '@milkdown/kit/preset/commonmark'
import { t } from '../i18n'
import { noteText } from './footnotes'
import { followNote, leadsToText } from './notes'
import type { EditorHost } from './types'
import { toggleUnderline } from './underline'

/** Width of the checkbox drawn before a checklist item; see document.css. */
const CHECKBOX_WIDTH = 28

/** Click behaviour, pasted pictures and the hint shown in an empty document. */
export const behaviour = (host: EditorHost, onUpdate: () => void) =>
  $prose(
    (ctx) =>
      new Plugin({
        view: () => ({ update: onUpdate }),
        // The code mark ends by itself after each character. When it was switched
        // on from the toolbar, keep it on until it is switched off.
        appendTransaction: (transactions, before, { selection, storedMarks, tr }) => {
          const code = inlineCodeSchema.type(ctx)
          const wasOn = before.storedMarks && code.isInSet(before.storedMarks)
          const typed = transactions.some((transaction) => transaction.docChanged)
          if (!wasOn || !typed || storedMarks || !selection.empty) return null
          const previous = selection.$from.nodeBefore
          return previous && code.isInSet(previous.marks) ? tr.addStoredMark(code.create()) : null
        },
        props: {
          decorations: ({ doc }) => {
            const only = doc.childCount === 1 && doc.firstChild
            if (!only || only.type.name !== 'paragraph' || only.content.size) return null
            const hint = { class: 'placeholder', 'data-placeholder': t('placeholder') }
            return DecorationSet.create(doc, [Decoration.node(0, only.nodeSize, hint)])
          },
          handlePaste: (_view, event) => {
            const { files = [], types = [] } = event.clipboardData ?? {}
            const image = [...files].find((file) => file.type.startsWith('image/'))
            // Word puts a picture of the text next to the text: prefer the text.
            if (!image || types.includes('text/html') || types.includes('text/plain')) return false
            host.onPasteImage(image)
            return true
          },
          handleDrop: (view, event) => {
            const files = [...(event.dataTransfer?.files ?? [])]
            // What is dragged inside the document is moved by the editor.
            if (!files.length || view.dragging) return false
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
            event.preventDefault()
            host.onDropFiles(files, at?.pos ?? view.state.doc.content.size)
            return true
          },
          handleKeyDown: (view, event) => {
            if (!event.ctrlKey || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'u') return false
            return toggleUnderline(ctx)(view.state, view.dispatch)
          },
          handleDOMEvents: {
            mouseover: ({ state, dom }, { target }) => {
              // On the element around the editor, which would undo a change to the link itself.
              const link = (target as HTMLElement).closest?.('a')
              const hint = link && !link.dataset.from ? 'linkHint' : leadsToText(target as Element) && 'noteHint'
              dom.parentElement!.title = hint ? t(hint) : ''
              const note = (target as HTMLElement).closest?.<HTMLElement>('sup[data-type="footnote_reference"]')
              if (note && !note.closest('.chapter')) note.title = noteText(state.doc, note.dataset.label ?? '')
              return false
            },
            mousedown: (view, event) => {
              // Moving the cursor there would draw the link again, and the click would miss it.
              const isLink = (event.target as HTMLElement).closest?.('a') && event.button === 0
              if (!isLink || !(event.ctrlKey || event.metaKey)) return toggleTask(view, event)
              event.preventDefault()
              return true
            },
            click: (view, event) => {
              if (event.target instanceof Element && followNote(view, event.target)) return true
              const link = (event.target as HTMLElement).closest?.('a')
              if (!link) return false
              event.preventDefault()
              const from = link.dataset.from
              if (from || event.ctrlKey || event.metaKey) {
                openLink(link, host.getPath())
              }
              return true
            },
          },
        },
      }),
  )

/** Links of chapters are relative to their own file. */
export const openLink = (link: HTMLAnchorElement, path: string | null) =>
  window.momark.openLink(link.getAttribute('href') ?? '', link.dataset.from ?? path)

function toggleTask(view: EditorView, event: MouseEvent): boolean {
  const item = (event.target as HTMLElement).closest?.<HTMLElement>('li[data-item-type="task"]')
  if (!item || item.closest('.chapter')) return false
  if (event.clientX > item.getBoundingClientRect().left + CHECKBOX_WIDTH) return false
  const $inside = view.state.doc.resolve(view.posAtDOM(item, 0))
  for (let depth = $inside.depth; depth > 0; depth--) {
    const node = $inside.node(depth)
    if (node.type.name !== 'list_item') continue
    const attrs = { ...node.attrs, checked: !node.attrs.checked }
    view.dispatch(view.state.tr.setNodeMarkup($inside.before(depth), undefined, attrs))
    event.preventDefault()
    return true
  }
  return false
}
