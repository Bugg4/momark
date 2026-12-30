/**
 * Automatic heading numbers. They are shown, listed in the contents and written
 * by the export, but are never part of the document's own text.
 */
export interface Numbering {
  pattern: PatternName
  /** First heading level with a number; the ones above are titles or parts. */
  from: number
}

type Format = (n: number) => string

const decimal: Format = String
const upperLetter: Format = (n) => {
  let letters = ''
  for (let rest = n; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters
  }
  return letters
}
const lowerLetter: Format = (n) => upperLetter(n).toLowerCase()
const ROMAN = Object.entries({
  M: 1000, CM: 900, D: 500, CD: 400, C: 100, XC: 90, L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1,
})
const upperRoman: Format = (n) => {
  let numeral = ''
  let rest = n
  for (const [letters, value] of ROMAN) {
    for (; rest >= value; rest -= value) numeral += letters
  }
  return numeral
}
const lowerRoman: Format = (n) => upperRoman(n).toLowerCase()

interface Pattern {
  /** One for each level; the last one is repeated. */
  formats: Format[]
  /** Show only the level's own number, as in "I. … A. … 1. …". */
  alone?: boolean
}

export const PATTERNS = {
  '1.2.3': { formats: [decimal] },
  'A.B.C': { formats: [upperLetter] },
  'A.b.c': { formats: [upperLetter, lowerLetter] },
  'A.1.2': { formats: [upperLetter, decimal] },
  'I.1.2': { formats: [upperRoman, decimal] },
  '1.a.i': { formats: [decimal, lowerLetter, lowerRoman, decimal, lowerLetter, lowerRoman] },
  outline: { formats: [upperRoman, upperLetter, decimal, lowerLetter, lowerRoman, decimal], alone: true },
} satisfies Record<string, Pattern>

export type PatternName = keyof typeof PATTERNS

export const isPattern = (name: string): name is PatternName => Object.hasOwn(PATTERNS, name)

/**
 * The number of each heading, given their levels in order; empty for those
 * without. A level of null is a heading that is not to be counted.
 */
export function numberHeadings(levels: (number | null)[], { pattern, from }: Numbering): string[] {
  const { formats, alone }: Pattern = PATTERNS[pattern]
  const counters: number[] = []
  return levels.map((level) => {
    if (level === null || level < from) return ''
    const depth = level - from
    counters.length = Math.min(counters.length, depth + 1)
    // A skipped level counts as if its first heading was there.
    while (counters.length < depth) counters.push(1)
    counters[depth] = (counters[depth] ?? 0) + 1
    const parts = counters.map((n, i) => (formats[i] ?? formats.at(-1)!)(n))
    if (alone) return `${parts.at(-1)}.`
    return parts.length === 1 ? `${parts[0]}.` : parts.join('.')
  })
}

/** Where to start by default: a single heading 1 at the top is the document's title. */
export function suggestStart(levels: number[]): number {
  const hasTitle = levels[0] === 1 && levels.length > 1 && levels.filter((level) => level === 1).length === 1
  return Math.min(6, ...(hasTitle ? levels.slice(1) : levels.length ? levels : [1]))
}
