import { expect, test } from 'vitest'
import { findAll } from '../../src/core/find'

const found = (text: string, words: string) => findAll(text, words).map(([start, end]) => text.slice(start, end))

test('ignores case, accents and typographic characters', () => {
  expect(found('Perché no? PERCHE sì, perche\u0301 no', 'perche')).toEqual(['Perché', 'PERCHE', 'perche\u0301'])
  expect(found('l’altro e l\'altro', "l'altro")).toEqual(['l’altro', "l'altro"])
  expect(found('two\u00a0words', 'two words')).toEqual(['two\u00a0words'])
  expect(found('una citta', 'città')).toEqual(['citta'])
})

test('finds every place once', () => {
  expect(findAll('aaaa', 'aa')).toEqual([
    [0, 2],
    [2, 4],
  ])
  expect(findAll('😀 test 😀', 'test')).toEqual([[3, 7]])
  expect(findAll('text', '')).toEqual([])
  expect(findAll('text', 'more')).toEqual([])
})
