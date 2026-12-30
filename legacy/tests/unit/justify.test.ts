import { expect, test } from 'vitest'
import { type Box, breakLines, guessLanguage } from '../../src/core/justify'

/** One unit for each character; "-" marks where a word may be hyphenated. */
const boxesOf = (text: string): Box[] =>
  text.split(/(?<=[ -])/).map((part, i, all) => {
    const isHyphen = part.endsWith('-')
    const isLast = i === all.length - 1
    return { width: part.replace(/[ -]$/, '').length, after: isLast ? null : isHyphen ? 'hyphen' : 'space', extra: 1 }
  })
const linesOf = (text: string, width: number) => {
  const parts = text.split(/(?<=[ -])/)
  const breaks = breakLines(boxesOf(text), width)
  let start = 0
  return [...breaks, parts.length - 1].map((end) => {
    const line = parts.slice(start, end + 1)
    start = end + 1
    const last = line.pop()!
    return line.join('').replaceAll('-', '') + last.trimEnd()
  })
}

test('lines fit, and nothing is lost', () => {
  const text = 'the quick brown fox jumps over the lazy dog and runs away from the farm at once'
  const lines = linesOf(text, 16)
  expect(lines.join(' ')).toBe(text)
  expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(16)
})

test('a line is left shorter if the ones after it get better', () => {
  // Filling each line in turn would give "aaa bb cc", and then "ddddd" on its own.
  expect(linesOf('aaa bb cc ddddd eeee ffff', 9)).toEqual(['aaa bb', 'cc ddddd', 'eeee ffff'])
})

test('long words are hyphenated only when it helps', () => {
  expect(linesOf('una respon-sabi-lità assai grande', 13)).toEqual(['una respon-', 'sabilità', 'assai grande'])
  expect(linesOf('una casa pic-cola ma bella', 11)).toEqual(['una casa', 'piccola ma', 'bella'])
})

test('words longer than the line, and nothing at all', () => {
  expect(linesOf('a bbbbbbbbbbbbbbbbbbbb c', 5)).toEqual(['a', 'bbbbbbbbbbbbbbbbbbbb', 'c'])
  expect(breakLines([], 10)).toEqual([])
})

test('languages', () => {
  expect(guessLanguage('La persona che vive in una casa con il cane e non è sola')).toBe('it')
  expect(guessLanguage('The person that lives in the house with a dog is not alone')).toBe('en')
  expect(guessLanguage('Der Mann ist nicht mit dem Hund auf der Straße')).toBe('de')
  expect(guessLanguage('12345')).toBeNull()
})
