import { expect, test } from 'vitest'
import { splitFrontMatter } from '../../src/core/frontmatter'
import { DEFAULT_SETTINGS, type DocumentSettings, readSettings, writeSettings } from '../../src/core/settings'

const some: DocumentSettings = {
  font: 'Times New Roman',
  justify: true,
  toc: { maxDepth: 3, includeSelf: false, includeFigures: true },
  numbering: { pattern: 'A.b.c', from: 2 },
}
const block =
  'momark:\n  font: Times New Roman\n  justify: true\n  toc-depth: 3\n  toc-images: true\n  heading-numbering: A.b.c\n  heading-numbering-from: 2\n'

test('only what differs from the defaults is written', () => {
  expect(writeSettings('', DEFAULT_SETTINGS)).toBe('')
  expect(writeSettings('', some)).toBe(`---\n${block}---\n\n`)
  expect(writeSettings(`---\n${block}---\n\n`, DEFAULT_SETTINGS)).toBe('')
  expect(splitFrontMatter(`${writeSettings('', some)}# A`).body).toBe('# A')
})

test('the rest of the front matter is untouched', () => {
  const others = '---\ntitle: x # y\ntoc-depth: 9\nlist:\n  - toc-self: true\n---\n\n\n'
  expect(readSettings(others)).toEqual(DEFAULT_SETTINGS)
  const both = writeSettings(others, some)
  expect(both).toBe(others.replace('\n---\n\n\n', `\n${block}---\n\n\n`))
  expect(readSettings(both)).toEqual(some)
  expect(writeSettings(both, DEFAULT_SETTINGS)).toBe(others)
})

test('written by hand: order, comments, quotes and unknown settings', () => {
  const text = `---\nmomark:   # mine\n    heading-numbering: "1.2.3" # numbers\n    # a note\n    future: 1\ntitle: x\n---\n`
  expect(readSettings(text).numbering).toEqual({ pattern: '1.2.3', from: 1 })
  expect(writeSettings(text, { ...DEFAULT_SETTINGS, toc: { ...DEFAULT_SETTINGS.toc, includeSelf: true } })).toBe(
    '---\nmomark:\n    toc-self: true\n    # a note\n    future: 1\ntitle: x\n---\n',
  )
})

test('any font name survives', () => {
  for (const font of ['A: b', '# x', 'x # y', '8514oem', "L'Été", 'M+ 1p', '游明朝', '- a']) {
    const text = writeSettings('', { ...DEFAULT_SETTINGS, font })
    expect(readSettings(text).font, text).toBe(font)
  }
})

test('nonsense is ignored', () => {
  const text = '---\nmomark:\n  toc-depth: 9\n  toc-self: maybe\n  heading-numbering: toString\n---\n'
  expect(readSettings(text)).toEqual(DEFAULT_SETTINGS)
  expect(readSettings('---\nmomark: yes\n---\n')).toEqual(DEFAULT_SETTINGS)
})
