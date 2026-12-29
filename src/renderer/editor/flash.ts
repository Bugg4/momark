/** Light something up for a moment, to show where a click has led. */
const DURATION = 1600

/** Wait for the page to scroll there: on a long way, the light would be out on arrival. */
function whenSeen(element: Element, run: () => void) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some(({ isIntersecting }) => isIntersecting)) return
    observer.disconnect()
    run()
  })
  observer.observe(element)
  // The user may have scrolled elsewhere.
  setTimeout(() => observer.disconnect(), 3000)
}

export const flash = (element: Element) => whenSeen(element, () => light(element))

/** Light up the text that a note is about, and the number of the note itself. */
export const flashSource = (reference: Element) =>
  whenSeen(reference, () => {
    light(reference)
    const rects = sourceOf(reference).flatMap((range) => [...range.getClientRects()])
    drawOver(reference, rects)
  })

/**
 * Drawn by the browser alone: the editor would undo a change to the element,
 * and React would not know about it.
 */
function light(element: Element) {
  if (element.tagName === 'IMG') return drawOver(element, [element.getBoundingClientRect()])
  const colour = getComputedStyle(element).getPropertyValue('--accent-soft')
  element.animate([{ backgroundColor: colour }, { backgroundColor: colour, offset: 0.5 }, {}], DURATION)
}

/** What is not an element, or would hide its background, is covered by a veil that scrolls with the page. */
function drawOver(element: Element, rects: DOMRect[]) {
  const page = element.closest('.page')
  // Beside the document, where the editor does not look.
  const parent = element.closest('.milkdown')
  if (!page || !parent) return
  const origin = page.getBoundingClientRect()
  for (const { x, y, width, height } of rects) {
    if (!width) continue
    const veil = document.createElement('div')
    veil.className = 'flash'
    veil.style.left = `${x - origin.x + page.scrollLeft}px`
    veil.style.top = `${y - origin.y + page.scrollTop}px`
    veil.style.width = `${width}px`
    veil.style.height = `${height}px`
    parent.append(veil)
    veil.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], DURATION).onfinish = () => veil.remove()
  }
}

const BLOCK = 'p, h1, h2, h3, h4, h5, h6, li, td, th, dd'
const PHRASE = 'a, strong, em, ins, del, code'
/** A longer one says little about where to look. */
const LONGEST_PHRASE = 80
const IN_WORD = /[\p{L}\p{M}\p{N}'’_-]/u

/**
 * Markdown says where a note is, not which words it is about: take the word
 * before it, or the whole phrase if that has a format of its own.
 */
function sourceOf(reference: Element): Range[] {
  const block = reference.closest(BLOCK)
  if (!block) return []
  const before: Text[] = []
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!(node.compareDocumentPosition(reference) & Node.DOCUMENT_POSITION_FOLLOWING)) break
    // Other notes may be in between.
    if (!node.parentElement!.closest('sup')) before.push(node)
  }

  const text = before.map((node) => node.data).join('')
  let end = text.length
  while (end && !IN_WORD.test(text[end - 1]!)) end--
  let start = end
  while (start && IN_WORD.test(text[start - 1]!)) start--
  if (start === end) return []

  let offset = 0
  const pieces = before.map((node) => ({ node, from: offset, to: (offset += node.length) }))
  const last = pieces.find(({ to }) => to >= end)!
  let phrase = last.node.parentElement!.closest(PHRASE)
  for (let outer = phrase; outer && block.contains(outer); outer = outer.parentElement!.closest(PHRASE)) phrase = outer
  if (phrase && block.contains(phrase)) {
    const from = pieces.find(({ node }) => phrase.contains(node))!.from
    if (end - from <= LONGEST_PHRASE) start = Math.min(start, from)
  }

  // One for each piece of text: a single one would count formatted text twice.
  return pieces
    .filter(({ from, to }) => to > start && from < end)
    .map(({ node, from, to }) => {
      const range = document.createRange()
      range.setStart(node, Math.max(start, from) - from)
      range.setEnd(node, Math.min(end, to) - from)
      return range
    })
}
