import type { Ctx } from '@milkdown/kit/ctx'
import { imageSchema } from '@milkdown/kit/preset/commonmark'
import type { Node } from '@milkdown/kit/prose/model'
import type { NodeView } from '@milkdown/kit/prose/view'
import { resolveFrom } from '../../core/paths'
import { selectEntries, type TocEntry, type TocItem } from '../../core/toc'
import { t } from '../i18n'
import { imageAddress, message, renderChapter, type Sources } from './chapters'
import type { EditorHost, OutlineEntry } from './types'

type Target = TocItem & { element: HTMLElement }

const OUTLINE = 'h1, h2, h3, h4, h5, h6, nav.toc, img[data-label]'

function readTarget(element: HTMLElement): Target {
  if (element.tagName === 'IMG') return { kind: 'figure', text: element.dataset.label!, element }
  if (element.tagName === 'NAV') return { kind: 'contents', text: t('toc'), element }
  return {
    kind: 'heading',
    text: visibleText(element),
    depth: Number(element.tagName[1]),
    omitted: element.hasAttribute('data-omitted'),
    element,
  }
}

/** Text of a heading, without HTML tags typed in it. */
function visibleText(heading: HTMLElement): string {
  if (!heading.querySelector('[data-type="html"]')) return heading.textContent ?? ''
  const copy = heading.cloneNode(true) as HTMLElement
  for (const tag of copy.querySelectorAll('[data-type="html"]')) tag.remove()
  return copy.textContent ?? ''
}

/** Everything on the page that depends on other parts of the document. */
export class LiveViews {
  readonly chapters = new Set<ChapterView>()
  readonly tocs = new Set<TocView>()
  private entries: TocEntry<Target>[] = []
  private scheduled = 0

  constructor(
    private readonly getRoot: () => HTMLElement | null,
    private readonly host: EditorHost,
  ) {}

  getPath = () => this.host.getPath()

  /** Re-read the imported files and redraw the ones that changed. */
  async refreshChapters() {
    await Promise.all([...this.chapters].map((chapter) => chapter.refresh()))
  }

  /** Redraw the tables of contents, at most once per frame. */
  updateTocs = () => {
    if (this.scheduled) return
    this.scheduled = requestAnimationFrame(() => {
      this.scheduled = 0
      const root = this.getRoot()
      if (!root) return
      const targets = [...root.querySelectorAll<HTMLElement>(OUTLINE)].map(readTarget)
      this.entries = selectEntries(targets, this.host.getTocOptions())
      const outline = this.entries.map(({ kind, text, depth }) => ({ kind, text, depth }))
      for (const toc of this.tocs) toc.draw(outline)
      this.host.onOutline(outline)
    })
  }

  elementOf = (index: number) => this.entries[index]?.item.element

  reveal = (index: number) => this.elementOf(index)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  destroy() {
    cancelAnimationFrame(this.scheduled)
  }
}

export class ChapterView implements NodeView {
  readonly dom = document.createElement('section')
  private readonly body = document.createElement('div')
  private sources: Sources = new Map()
  private run = 0

  constructor(
    private readonly ctx: Ctx,
    private readonly node: Node,
    private readonly live: LiveViews,
  ) {
    const { url, label } = node.attrs as { url: string; label: string }
    this.dom.className = 'chapter'
    this.dom.contentEditable = 'false'
    const bar = document.createElement('header')
    const name = document.createElement('span')
    name.textContent = label || url
    name.title = url
    const edit = document.createElement('button')
    edit.type = 'button'
    edit.textContent = t('editChapter')
    edit.addEventListener('click', this.open)
    this.dom.addEventListener('dblclick', this.open)
    bar.append(name, edit)
    this.body.className = 'chapter-body'
    this.body.append(message(t('loading'), 'info'))
    this.dom.append(bar, this.body)
    live.chapters.add(this)
    void this.render()
  }

  private open = () => window.momark.openLink(this.node.attrs.url, this.live.getPath())

  private async render() {
    const run = ++this.run
    const sources: Sources = new Map()
    const content = await renderChapter(this.ctx, this.node.attrs.url, this.live.getPath(), sources)
    if (run !== this.run) return
    this.sources = sources
    this.body.replaceChildren(content)
    this.live.updateTocs()
  }

  async refresh() {
    const path = resolveFrom(this.live.getPath(), this.node.attrs.url)
    let changed = !path || !this.sources.has(path)
    for (const [file, text] of this.sources) {
      if (changed) break
      changed = (await window.momark.readChapter(file)) !== text
    }
    if (changed) await this.render()
  }

  update(node: Node) {
    return node.sameMarkup(this.node)
  }
  ignoreMutation() {
    return true
  }
  stopEvent(event: Event) {
    return event.target instanceof HTMLButtonElement
  }
  destroy() {
    this.run++
    this.live.chapters.delete(this)
  }
}

export class TocView implements NodeView {
  readonly dom = document.createElement('nav')
  private drawn = ''

  constructor(private readonly live: LiveViews) {
    this.dom.className = 'toc'
    this.dom.contentEditable = 'false'
    live.tocs.add(this)
    live.updateTocs()
  }

  draw(entries: OutlineEntry[]) {
    const key = JSON.stringify(entries)
    if (key === this.drawn) return
    this.drawn = key
    const title = document.createElement('strong')
    title.textContent = t('toc')
    if (!entries.length) return this.dom.replaceChildren(title, message(t('tocEmpty'), 'info'))
    const top = Math.min(...entries.map((entry) => entry.depth))
    const list = document.createElement('ol')
    entries.forEach(({ kind, text, depth }, i) => {
      const item = document.createElement('li')
      item.className = kind
      item.style.setProperty('--level', String(depth - top))
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = text
      button.dataset.tocEntry = String(i)
      button.addEventListener('click', () => this.live.reveal(i))
      item.append(button)
      list.append(item)
    })
    this.dom.replaceChildren(title, list)
  }

  update(node: Node) {
    return node.type.name === 'toc'
  }
  ignoreMutation() {
    return true
  }
  stopEvent(event: Event) {
    return event.target instanceof HTMLButtonElement
  }
  destroy() {
    this.live.tocs.delete(this)
  }
}

export class ImageView implements NodeView {
  readonly dom = document.createElement('img')

  constructor(
    private node: Node,
    getPath: () => string | null,
  ) {
    const { src, alt, title } = node.attrs
    const address = imageAddress(src, getPath())
    if (address) this.dom.src = address
    this.dom.alt = alt || src
    if (title) this.dom.title = title
    if (alt || title) this.dom.dataset.label = alt || title
  }

  update(node: Node) {
    return node.sameMarkup(this.node)
  }
}

/**
 * Never put the raw address in `src`: the browser would fetch it before we can
 * check it, relative to the program's own folder.
 */
export const safeImageSchema = imageSchema.extendSchema((previous) => (ctx) => {
  const base = previous(ctx)
  return {
    ...base,
    parseDOM: [
      {
        tag: 'img[data-src]',
        getAttrs: (dom) => ({
          src: dom.dataset.src ?? '',
          alt: dom.getAttribute('alt') ?? '',
          title: dom.getAttribute('title') ?? '',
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
      },
    ],
  }
})
