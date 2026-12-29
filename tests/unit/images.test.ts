import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import { expect, test } from 'vitest'
import { exportSingleFile } from '../../src/core/export'
import { readImageTag } from '../../src/core/images'
import { parseMarkdown } from '../../src/core/parse'
import { rebaseMarkdown } from '../../src/core/rebase'
import { STRINGIFY_OPTIONS } from '../../src/core/style'

const write = (markdown: string, width: number) => {
  const tree = parseMarkdown(markdown)
  visit(tree, 'image', (node) => void (node.data = { width }))
  return unified().use(remarkGfm).use(remarkStringify, STRINGIFY_OPTIONS).stringify(tree)
}
const images = (markdown: string) => {
  const found: unknown[] = []
  visit(parseMarkdown(markdown), 'image', ({ url, alt, title, data }) => {
    found.push([url, alt, title ?? '', data?.width ?? null])
  })
  return found
}

test('which tags are pictures', () => {
  expect(readImageTag('<img src="a.png">')).toMatchObject({ url: 'a.png', width: null })
  expect(readImageTag(`<IMG width=30 height='4' src='a&amp;b.png' alt="&quot;x&#34;"/>`)).toMatchObject({
    url: 'a&b.png',
    alt: '"x"',
    width: 30,
  })
  for (const tag of ['<img>', '<img alt="a">', '<img src="a" onerror="x">', '<img src="a" width="50%">', '<b>']) {
    expect(readImageTag(tag)).toBeNull()
  }
})

test('a width survives writing and reading, wherever the picture is', () => {
  const places = [
    '![a](a.png)',
    'text ![a](a.png) text',
    '![a](a.png)\nsecond *line*',
    '![a](a.png)\\\nsecond *line*',
    '![a](a.png) ![a](a.png)\nx',
    '> ![a](a.png)\n> second *line*',
    '- ![a](a.png)\n  second *line*',
    '- ![a](a.png)',
    '# ![a](a.png)',
    '[![a](a.png)](b.md)',
    '| x |\n| - |\n| ![a \\| "b" <c> & d](a.png) |',
    '![a](a%20b.png "a title")',
  ]
  for (const place of places) {
    const written = write(place, 300)
    expect(written).toContain('width="300"')
    const expected = images(place).map((image) => [...(image as unknown[]).slice(0, 3), 300])
    expect(images(written), written).toEqual(expected)
    // Everything around it still reads the same.
    const shape = (markdown: string) => {
      const types: string[] = []
      visit(parseMarkdown(markdown), (node) => void types.push(node.type))
      return types
    }
    expect(shape(written), written).toEqual(shape(place))
  }
})

test('save as elsewhere and export follow resized pictures', async () => {
  const text = 'a\n\n<img src="i/a%20b.png" alt="x" width="30">\n\nand <img width=5 src=b.png> here\n'
  expect(rebaseMarkdown(text, '/a/m.md', '/a/new/m.md')).toBe(
    'a\n\n<img src="../i/a%20b.png" alt="x" width="30">\n\nand <img width=5 src=../b.png> here\n',
  )
  const files: Record<string, string> = { '/a/ch/1.md': '<img src="p.png" alt="P" width="30">\n' }
  const { markdown } = await exportSingleFile('!include [c](ch/1.md)', '/a/m.md', '/a/o.md', async (p) => files[p]!)
  expect(markdown).toBe('<img src="ch/p.png" alt="P" width="30">\n')
})
