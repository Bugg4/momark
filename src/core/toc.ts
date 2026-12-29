import { numberHeadings, type Numbering } from './numbering'

/** What the user wants to see in the table of contents. */
export interface TocOptions {
  /** Deepest heading level to list, 1 to 6. */
  maxDepth: number
  /** List the table of contents itself. */
  includeSelf: boolean
  /** List pictures that have a label. */
  includeFigures: boolean
}

export const DEFAULT_TOC_OPTIONS: TocOptions = { maxDepth: 6, includeSelf: false, includeFigures: false }

/** Something in the document that may be listed, in document order. */
export type TocItem =
  | { kind: 'heading'; text: string; depth: number; omitted: boolean; unnumbered?: boolean; number?: string }
  | { kind: 'figure' | 'contents'; text: string }

export interface TocEntry<T = unknown> {
  kind: TocItem['kind']
  text: string
  /** Automatic number, or empty. */
  number: string
  /** Heading level, or the level a figure or the contents are listed at. */
  depth: number
  item: T
}

/** Give all headings their number, also those that are not listed. */
export function numberItems(items: TocItem[], numbering: Numbering | null) {
  const headings = items.filter((item) => item.kind === 'heading')
  const numbers = numbering ? numberHeadings(headings.map(({ depth, unnumbered }) => (unnumbered ? null : depth)), numbering) : []
  headings.forEach((heading, i) => (heading.number = numbers[i] ?? ''))
}

/**
 * Choose what to list. Figures go one level below the listed heading they are
 * under; the contents go next to the headings that follow them.
 */
export function selectEntries<T extends TocItem>(items: T[], options: TocOptions): TocEntry<T>[] {
  const isListed = (item: TocItem) =>
    item.text.trim() !== '' &&
    (item.kind === 'heading'
      ? !item.omitted && item.depth <= options.maxDepth
      : item.kind === 'figure'
        ? options.includeFigures
        : options.includeSelf)
  const listed = items.filter(isListed)

  // Level of the next listed heading, for each entry.
  const following: (number | null)[] = []
  let next: number | null = null
  for (let i = listed.length - 1; i >= 0; i--) {
    const item = listed[i]!
    if (item.kind === 'heading') next = item.depth
    following[i] = next
  }

  let current: number | null = null
  return listed.map((item, i) => {
    let depth: number
    if (item.kind === 'heading') depth = current = item.depth
    else if (item.kind === 'figure') depth = current === null ? (following[i] ?? 1) : current + 1
    else depth = following[i] ?? current ?? 1
    const number = (item.kind === 'heading' && item.number) || ''
    return { kind: item.kind, text: item.text.trim().replace(/\s+/g, ' '), number, depth, item }
  })
}
