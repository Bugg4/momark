import { imageSchema } from '@milkdown/kit/preset/commonmark'
import type { Node } from '@milkdown/kit/prose/model'
import { NodeSelection } from '@milkdown/kit/prose/state'
import type { EditorView, NodeView } from '@milkdown/kit/prose/view'
import { t } from '../i18n'
import { imageAddress } from './chapters'

const MIN_WIDTH = 32

/** Change some attributes of the picture at a position, and select it. */
export function setImage({ state, dispatch }: EditorView, at: number, attrs: Record<string, unknown>) {
  const node = state.doc.nodeAt(at)
  if (node?.type.name !== 'image') return
  const tr = state.tr.setNodeMarkup(at, undefined, { ...node.attrs, ...attrs })
  dispatch(tr.setSelection(NodeSelection.create(tr.doc, at)))
}

/** A picture with a corner to drag. */
export class ImageView implements NodeView {
  readonly dom = document.createElement('span')
  private readonly image = document.createElement('img')
  private readonly handle = document.createElement('span')
  /** Ends the drag in progress, if any. */
  private stop: (() => void) | null = null

  constructor(
    private node: Node,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
    getPath: () => string | null,
  ) {
    this.dom.className = 'image'
    this.handle.className = 'image-resize'
    this.handle.title = t('imageResize')
    this.handle.addEventListener('pointerdown', this.startResize)
    this.handle.addEventListener('dblclick', () => this.save(null))
    this.image.addEventListener('error', () => this.dom.classList.add('failed'))
    const address = imageAddress(node.attrs.src, getPath())
    if (address) this.image.src = address
    else this.dom.classList.add('failed')
    this.dom.append(this.image, this.handle)
    this.draw()
  }

  private draw() {
    const { src, alt, title, width } = this.node.attrs
    this.image.alt = alt || src
    this.image.title = title
    this.image.dataset.label = alt || title
    if (!this.image.dataset.label) delete this.image.dataset.label
    this.image.style.width = width ? `${width}px` : ''
  }

  private save(width: number | null) {
    const at = this.getPos()
    if (at !== undefined && width !== this.node.attrs.width) setImage(this.view, at, { width })
  }

  private startResize = (event: PointerEvent) => {
    if (event.button !== 0 || this.stop) return
    event.preventDefault()
    this.handle.setPointerCapture(event.pointerId)
    const startWidth = this.image.getBoundingClientRect().width
    let width: number | null = null

    const move = ({ clientX }: PointerEvent) => {
      const wanted = startWidth + clientX - event.clientX
      if (width === null && Math.abs(wanted - startWidth) < 2) return // Just a click.
      this.dom.classList.add('resizing')
      this.image.style.width = `${Math.max(MIN_WIDTH, Math.round(wanted))}px`
      // The page may allow less than that.
      width = Math.round(this.image.getBoundingClientRect().width)
      this.dom.dataset.size = `${width} × ${Math.round(this.image.getBoundingClientRect().height)}`
    }
    const finish = () => {
      const chosen = width
      this.stop?.()
      if (chosen !== null) this.save(chosen)
    }
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== 'Escape') return
      key.preventDefault()
      key.stopPropagation()
      this.stop?.()
    }
    this.stop = () => {
      this.stop = null
      this.handle.removeEventListener('pointermove', move)
      this.handle.removeEventListener('pointerup', finish)
      this.handle.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', onKey, true)
      this.dom.classList.remove('resizing')
      this.draw()
    }
    const cancel = () => this.stop?.()
    this.handle.addEventListener('pointermove', move)
    this.handle.addEventListener('pointerup', finish)
    this.handle.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', onKey, true)
  }

  update(node: Node) {
    if (node.type !== this.node.type || node.attrs.src !== this.node.attrs.src) return false
    this.node = node
    if (!this.stop) this.draw()
    return true
  }
  stopEvent(event: Event) {
    return event.target === this.handle
  }
  ignoreMutation() {
    return true
  }
  destroy() {
    this.stop?.()
  }
}

/**
 * Pictures with an optional width. The raw address is never put in `src`: the
 * browser would fetch it before we can check it, relative to the program's own
 * folder.
 */
export const imageWithSizeSchema = imageSchema.extendSchema((previous) => (ctx) => {
  const base = previous(ctx)
  return {
    ...base,
    attrs: { ...base.attrs, width: { default: null, validate: 'number|null' } },
    parseDOM: [
      {
        tag: 'img[data-src]',
        getAttrs: (dom) => ({
          src: dom.dataset.src ?? '',
          alt: dom.getAttribute('alt') ?? '',
          title: dom.getAttribute('title') ?? '',
          width: Number(dom.getAttribute('width')) || null,
        }),
      },
      ...(base.parseDOM ?? []),
    ],
    toDOM: ({ attrs }) => [
      'img',
      {
        'data-src': attrs.src,
        'data-label': attrs.alt || attrs.title || null,
        alt: attrs.alt,
        title: attrs.title || null,
        width: attrs.width,
      },
    ],
    parseMarkdown: {
      ...base.parseMarkdown,
      runner: (state, { url, alt, title, data }, type) => {
        const width = (data as { width?: number | null } | undefined)?.width ?? null
        state.addNode(type, { src: url, alt: alt ?? '', title: title ?? '', width })
      },
    },
    toMarkdown: {
      ...base.toMarkdown,
      runner: (state, { attrs: { src, alt, title, width } }) => {
        state.addNode('image', undefined, undefined, { url: src, alt, title, data: { width } })
      },
    },
  }
})
