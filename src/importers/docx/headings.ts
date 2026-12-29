import type { Heading } from 'mdast'
import { type Numbering, type PatternName, PATTERNS } from '../../core/numbering'
import type { ParagraphInfo } from './package'

export interface ImportedHeading {
  node: Heading
  /** Its automatic number in Word. */
  number: ParagraphInfo['list']
}

const FORMATS: Record<PatternName, string[]> = {
  '1.2.3': ['decimal'],
  'A.B.C': ['upperLetter'],
  'A.b.c': ['upperLetter', 'lowerLetter'],
  'A.1.2': ['upperLetter', 'decimal'],
  'I.1.2': ['upperRoman', 'decimal'],
  '1.a.i': ['decimal', 'lowerLetter', 'lowerRoman'],
  outline: ['upperRoman', 'upperLetter', 'decimal', 'lowerLetter', 'lowerRoman', 'decimal'],
}

const mostCommon = <T>(values: T[]): T | undefined => {
  const counts = new Map<T, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/**
 * Choose the pattern most like the numbers that the headings have in Word, or
 * null if they have none. The headings without a number are marked.
 */
export function chooseNumbering(headings: ImportedHeading[]): { numbering: Numbering; exact: boolean } | null {
  const numbered = headings.filter(({ number }) => number?.ordered)
  // One or two in a long document are more likely a slip than a system.
  if (!numbered.length || numbered.length < Math.min(3, headings.length)) return null

  const from = Math.min(...numbered.map(({ node }) => node.depth))
  const levels = [1, 2, 3, 4, 5, 6].flatMap((depth) => {
    const numbers = numbered.filter(({ node }) => node.depth === depth).map(({ number }) => number!)
    if (!numbers.length) return []
    const format = mostCommon(numbers.map((number) => number.format.format))!
    // "%1.%2" shows the numbers above it too; "%2." only its own.
    const alone = mostCommon(numbers.map(({ format: { text } }) => (text.match(/%\d/g)?.length ?? 1) === 1))!
    return [{ index: depth - from, count: numbers.length, format, alone }]
  })

  const score = (pattern: PatternName) => {
    const formats = FORMATS[pattern]
    const { alone = false } = PATTERNS[pattern] as { alone?: boolean }
    let total = 0
    for (const level of levels) {
      if ((formats[level.index] ?? formats.at(-1)) === level.format) total += 3 * level.count
      if (level.index > 0 && level.alone === alone) total += level.count
    }
    return total
  }
  const pattern = (Object.keys(PATTERNS) as PatternName[]).reduce((best, next) =>
    score(next) > score(best) ? next : best,
  )
  const perfect = levels.reduce((sum, { index, count }) => sum + count * (index > 0 ? 4 : 3), 0)

  for (const { node, number } of headings) {
    if (!number?.ordered && node.depth >= from) node.data = { ...node.data, unnumbered: true }
  }
  return { numbering: { pattern, from }, exact: score(pattern) === perfect }
}
