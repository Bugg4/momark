import { expect, test } from 'vitest'
import { exportSingleFile } from '../../src/core/export'
import { numberHeadings, type PatternName, suggestStart } from '../../src/core/numbering'

test('patterns', () => {
  const levels = [1, 2, 3, 3, 2, 1, 2]
  const run = (pattern: PatternName, from = 1) => numberHeadings(levels, { pattern, from }).join(' ')
  expect(run('1.2.3')).toBe('1. 1.1 1.1.1 1.1.2 1.2 2. 2.1')
  expect(run('A.B.C')).toBe('A. A.A A.A.A A.A.B A.B B. B.A')
  expect(run('A.b.c')).toBe('A. A.a A.a.a A.a.b A.b B. B.a')
  expect(run('A.1.2')).toBe('A. A.1 A.1.1 A.1.2 A.2 B. B.1')
  expect(run('I.1.2')).toBe('I. I.1 I.1.1 I.1.2 I.2 II. II.1')
  expect(run('1.a.i')).toBe('1. 1.a 1.a.i 1.a.ii 1.b 2. 2.a')
  expect(run('outline')).toBe('I. A. 1. 2. B. II. A.')
  // Headings above the first level have none, and do not restart the count.
  expect(run('1.2.3', 2)).toBe(' 1. 1.1 1.2 2.  3.')
})

test('skipped levels and long lists', () => {
  expect(numberHeadings([1, 3, 3, 2], { pattern: '1.2.3', from: 1 })).toEqual(['1.', '1.1.1', '1.1.2', '1.2'])
  const many = numberHeadings(Array(53).fill(1), { pattern: 'A.B.C', from: 1 })
  expect([many[25], many[26], many[51], many[52]]).toEqual(['Z.', 'AA.', 'AZ.', 'BA.'])
  const roman = numberHeadings(Array(49).fill(1), { pattern: 'I.1.2', from: 1 })
  expect([roman[3], roman[8], roman[39], roman[48]]).toEqual(['IV.', 'IX.', 'XL.', 'XLIX.'])
})

test('where to start', () => {
  expect(suggestStart([1, 2, 3, 2])).toBe(2)
  expect(suggestStart([1, 2, 1])).toBe(1)
  expect(suggestStart([2, 3])).toBe(2)
  expect(suggestStart([1])).toBe(1)
  expect(suggestStart([])).toBe(1)
})

test('export writes the numbers, once, and follows links to headings', async () => {
  const main =
    '---\nmomark:\n  heading-numbering: 1.2.3\n  heading-numbering-from: 2\n---\n\n# T\n\n[toc]\n\n## One\n\nsee [there](#two)\n\n!include [c](c.md)\n\n## End\n'
  const { markdown } = await exportSingleFile(main, '/m.md', '/o.md', async () => '## Two\n\n### Deep\n')
  expect(markdown).toBe(
    [
      '# T\n',
      '- [T](#t)\n  - [1. One](#1-one)\n  - [2. Two](#2-two)\n    - [2.1 Deep](#21-deep)\n  - [3. End](#3-end)\n',
      '## 1. One\n',
      'see [there](#2-two)\n',
      '## 2. Two\n',
      '### 2.1 Deep\n',
      '## 3. End\n',
    ].join('\n'),
  )
})

test('headings without a number do not count', () => {
  expect(numberHeadings([null, 1, 2, null, 2, 1], { pattern: '1.2.3', from: 1 })).toEqual([
    '',
    '1.',
    '1.1',
    '',
    '1.2',
    '2.',
  ])
})
