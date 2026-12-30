import { Selection, TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { findAll } from '../../core/find'

const BLOCK = 'p, h1, h2, h3, h4, h5, h6, li, td, th, pre, dd'
/** Repeated or drawn by the program, or hidden. */
const SKIPPED = 'nav.toc, button, sup[data-type], dt, .chapter-body dl'
/** Room to leave above and below what was found, also for the find bar. */
const MARGIN = 70

export interface Found {
  /** From 1; 0 if there is nothing. */
  current: number
  count: number
}

/**
 * Finds text on the page, imported chapters included. The browser draws the
 * highlights (CSS.highlights), so neither the text nor the page changes.
 */
export class Finder {
  private ranges: Range[] = []
  private index = -1
  /** Where to go on from: the last thing found. */
  private origin: Range | null = null

  constructor(
    private readonly view: EditorView,
    /** What scrolls. */
    private readonly page: HTMLElement,
  ) {}

  /**
   * Look for some words, from where the last ones were found, or from the top
   * of the page on screen. `quiet` leaves the page where it is.
   */
  search(words: string, quiet = false): Found {
    const previous = this.origin?.startContainer.isConnected ? this.origin : null
    this.ranges = this.find(words)
    const top = this.page.getBoundingClientRect().top
    const next = this.ranges.findIndex((range) =>
      previous
        ? range.compareBoundaryPoints(Range.START_TO_START, previous) >= 0
        : range.getBoundingClientRect().bottom > top,
    )
    this.index = this.ranges.length ? Math.max(0, next) : -1
    this.show(quiet)
    return this.found()
  }

  /** Go to the next one, or to the previous one. */
  step(by: 1 | -1): Found {
    const { length } = this.ranges
    if (length) this.index = (this.index + by + length) % length
    this.show(false)
    return this.found()
  }

  /** Select what was found, to go on writing from there. */
  close() {
    const range = this.ranges[this.index]
    this.clear()
    const { dom, state } = this.view
    if (!range?.startContainer.isConnected || !dom.contains(range.startContainer)) return
    if (range.startContainer.parentElement!.closest('.chapter, .chapter-notes')) return
    const at = (node: Node, offset: number) => state.doc.resolve(this.view.posAtDOM(node, offset))
    const [$from, $to] = [at(range.startContainer, range.startOffset), at(range.endContainer, range.endOffset)]
    const selection = $from.parent.inlineContent ? TextSelection.between($from, $to) : Selection.near($from)
    this.view.dispatch(state.tr.setSelection(selection))
  }

  clear() {
    CSS.highlights.delete('found')
    CSS.highlights.delete('found-current')
    this.ranges = []
    this.index = -1
    this.origin = null
  }

  private found = (): Found => ({ current: this.index + 1, count: this.ranges.length })

  private find(words: string): Range[] {
    const ranges: Range[] = []
    let block: Element | null = null
    let nodes: Text[] = []
    const flush = () => {
      if (!nodes.length) return
      const text = nodes.map(({ data }) => data).join('')
      let node = 0
      let before = 0
      const locate = (at: number, isEnd: boolean): [Text, number] => {
        while (at > before + nodes[node]!.length || (!isEnd && at === before + nodes[node]!.length)) {
          before += nodes[node++]!.length
        }
        return [nodes[node]!, at - before]
      }
      for (const [start, end] of findAll(text, words)) {
        const range = document.createRange()
        range.setStart(...locate(start, false))
        range.setEnd(...locate(end, true))
        ranges.push(range)
      }
      nodes = []
    }
    const walker = document.createTreeWalker(this.view.dom, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) =>
      node instanceof Element && node.matches(SKIPPED) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    )
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node instanceof Element) {
        if (node.tagName === 'BR') flush()
        continue
      }
      const own = node.parentElement!.closest(BLOCK)
      if (own !== block) flush()
      block = own
      nodes.push(node as Text)
    }
    flush()
    return ranges
  }

  private show(quiet: boolean) {
    const range = this.ranges[this.index]
    CSS.highlights.set('found', new Highlight(...this.ranges))
    const current = new Highlight(...(range ? [range] : []))
    current.priority = 1
    CSS.highlights.set('found-current', current)
    if (!range) return
    this.origin = range
    if (quiet) return
    // Sideways too, in a wide table.
    const element = range.startContainer.parentElement!
    if (element.closest('table')) element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const page = this.page.getBoundingClientRect()
    const { top, bottom } = range.getBoundingClientRect()
    if (top >= page.top + MARGIN && bottom <= page.bottom - MARGIN) return
    this.page.scrollTop += (top + bottom) / 2 - (page.top + page.bottom) / 2
  }
}
