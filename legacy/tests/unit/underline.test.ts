import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { expect, test } from 'vitest'
import { parseMarkdown } from '../../src/core/parse'
import { placeToSource, sourceToPlace } from '../../src/core/places'
import { STRINGIFY_OPTIONS } from '../../src/core/style'

const write = (markdown: string) =>
  unified().use(remarkGfm).use(remarkStringify, STRINGIFY_OPTIONS).stringify(parseMarkdown(markdown)).trim()

test('underline survives reading and writing', () => {
  for (const text of [
    'a <ins>b</ins> c',
    '<u>b</u>',
    'a <ins>b **c** <u>d</u></ins> *<ins>e</ins>*',
    '| <ins>a</ins> | b |\n| ------------ | - |\n| c            | d |',
    '# <ins>T</ins>',
    'a <ins>b',
    'a</u> b',
  ]) {
    expect(write(text)).toBe(text)
  }
  const [paragraph] = parseMarkdown('a <INS>b</INS>').children
  expect(paragraph).toMatchObject({ children: [{ value: 'a ' }, { type: 'underline', tag: 'ins' }] })
})

test('the cursor finds its place in it', () => {
  const text = 'a <ins>bcd</ins> e'
  expect(placeToSource(text, { block: 0, offset: 3 })).toBe('a <ins>b'.length)
  expect(sourceToPlace(text, 'a <ins>b'.length)).toEqual({ block: 0, offset: 3 })
})
