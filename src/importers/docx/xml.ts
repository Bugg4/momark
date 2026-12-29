import { DOMParser, type Document, type Element, type Node, XMLSerializer } from '@xmldom/xmldom'

export type { Document, Element }

export const parseXml = (text: string): Document =>
  new DOMParser({ onError: () => {} }).parseFromString(text, 'text/xml')

export const writeXml = (document: Document) => new XMLSerializer().serializeToString(document)

/** Elements by their usual prefixed name, e.g. "w:p": every program writes the same prefixes. */
export const all = (parent: Document | Element, name: string): Element[] => [...parent.getElementsByTagName(name)]

export const children = (parent: Element): Element[] => {
  const found: Element[] = []
  for (let node: Node | null = parent.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 1) found.push(node as Element)
  }
  return found
}

/** Follow child elements by name. */
export function child(parent: Element | undefined, ...names: string[]): Element | undefined {
  let element = parent
  for (const name of names) element = element && children(element).find((node) => node.nodeName === name)
  return element
}

/** The `w:val` of a descendant, which holds most of Word's properties. */
export const val = (parent: Element | undefined, ...names: string[]): string | undefined =>
  child(parent, ...names)?.getAttribute('w:val') ?? undefined

export function closest(element: Element, name: string): Element | undefined {
  for (let node = element.parentNode; node; node = node.parentNode) {
    if (node.nodeName === name) return node as Element
  }
  return undefined
}
