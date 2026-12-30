import { expect, test } from 'vitest'
import { placeToSource, sourceToPlace } from '../../src/core/places'

/** The cursor is at "|" in the source. */
const placeIn = (marked: string) => sourceToPlace(marked.replace('|', ''), marked.indexOf('|'))
const show = (markdown: string, block: number, offset: number) => {
  const at = placeToSource(markdown, { block, offset })
  return `${markdown.slice(0, at)}|${markdown.slice(at)}`
}

test('characters that are not shown are skipped', () => {
  expect(placeIn('---\na: b\n---\n\n# Ti|tle')).toEqual({ block: 0, offset: 2 })
  expect(placeIn('#| Title')).toEqual({ block: 0, offset: 0 })
  expect(placeIn('a **bo|ld** c')).toEqual({ block: 0, offset: 4 })
  expect(placeIn('a **bold*|* c')).toEqual({ block: 0, offset: 6 })
  expect(placeIn('[site](https://a.|it) x')).toEqual({ block: 0, offset: 4 })
  expect(placeIn('---\na: |b\n---\n\nx')).toEqual({ block: 0, offset: 0 })

  expect(show('a **bold** c', 0, 6)).toBe('a **bold|** c')
  expect(show('a **bold** c', 0, 7)).toBe('a **bold** |c')
  expect(show('## Title', 0, 0)).toBe('## |Title')
  expect(show('a \\* &amp; b', 0, 5)).toBe('a \\* &amp;| b')
  expect(show('a `x*y` b', 0, 3)).toBe('a `x|*y` b')
})

test('blocks of all kinds are counted', () => {
  const text =
    '# T\n\n[toc]\n\n- a\n- \n- c\n\n> q\n> r\n\n```js\nlet x\n```\n\n[x]: y.md\n\n!include [A](a.md)\n\nend\n'
  expect(show(text, 2, 1)).toContain('- a|\n')
  expect(show(text, 3, 0)).toContain('- a\n- |\n- c')
  expect(show(text, 5, 1)).toContain('> q|\n')
  expect(show(text, 5, 2)).toContain('> r|\n')
  expect(show(text, 6, 3)).toContain('```js\nlet| x')
  expect(show(text, 8, 1)).toContain('\n\ne|nd')
  expect(show(text, 99, 0)).toBe(`${text}|`)
  expect(placeToSource(text, { block: 8, offset: 0, before: true })).toBe(text.indexOf('\n\nend') + 1)
})

test('tables, with cells left out', () => {
  const text = '<!-- momark: fit table -->\n| a | b |\n| --- | --- |\n| c |\n|  | dd |\n\nend'
  expect(show(text, 0, 1)).toContain('| a| | b |')
  expect(show(text, 2, 1)).toContain('| c| |')
  expect(show(text, 4, 0)).toContain('| | | dd |')
  expect(show(text, 5, 2)).toContain('| dd| |')
  expect(show(text, 6, 0)).toContain('\n\n|end')
})

test('every place survives going there and back', () => {
  const text =
    '# One *two* `th` \\# &lt;\n\n1. a\n   b\n2. [l](x.md)**m**\n\n> - q &copy; &amp;amp;\n>   r\n\n| x | `y` |\n| - | - |\n| z\\|z | |\n\n```\na\n\nb\n```\n\n    in\n    dent\n'
  let places = 0
  for (let block = 0; block < 12; block++) {
    for (let offset = 0; offset < 30; offset++) {
      const at = placeToSource(text, { block, offset })
      const place = sourceToPlace(text, at)
      if (place.block !== block || place.offset < offset) break // Past its end.
      places++
      expect(place).toEqual({ block, offset })
    }
  }
  expect(places).toBeGreaterThan(50)
})
