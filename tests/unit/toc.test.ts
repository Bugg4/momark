import { describe, expect, test } from 'vitest'
import { exportSingleFile } from '../../src/core/export'
import { OMIT_COMMENT } from '../../src/core/omissions'
import { readOutline } from '../../src/core/outline'
import { DEFAULT_TOC_OPTIONS, selectEntries, type TocItem, type TocOptions } from '../../src/core/toc'

const heading = (text: string, depth: number, omitted = false): TocItem => ({ kind: 'heading', text, depth, omitted })
const all: TocOptions = { maxDepth: 6, includeSelf: true, includeFigures: true }

describe('choosing entries', () => {
  const items: TocItem[] = [
    heading('Book', 1),
    { kind: 'contents', text: 'Contents' },
    heading('One', 2),
    { kind: 'figure', text: 'Cat' },
    heading('Deep', 3),
    { kind: 'figure', text: 'Dog' },
    heading('Hidden', 2, true),
    { kind: 'figure', text: '' },
  ]
  const listed = (options: Partial<TocOptions>) =>
    selectEntries(items, { ...DEFAULT_TOC_OPTIONS, ...options }).map(({ text, depth }) => `${depth} ${text}`)

  test('options', () => {
    expect(listed({})).toEqual(['1 Book', '2 One', '3 Deep'])
    expect(listed({ maxDepth: 2 })).toEqual(['1 Book', '2 One'])
    expect(listed(all)).toEqual(['1 Book', '2 Contents', '2 One', '3 Cat', '3 Deep', '4 Dog'])
    expect(listed({ maxDepth: 1, includeFigures: true })).toEqual(['1 Book', '2 Cat', '2 Dog'])
  })
  test('without headings', () => {
    expect(selectEntries([{ kind: 'figure', text: 'Cat' }], all)).toMatchObject([{ text: 'Cat', depth: 1 }])
  })
})

test('omission comments: above, trailing, other spelling, nested, not before other text', async () => {
  const text = [
    `${OMIT_COMMENT}\n# A`,
    `<!-- omit in toc -->\n\n## B`,
    `## C <!-- omit in toc -->`,
    `> ${OMIT_COMMENT}\n> ## D`,
    `${OMIT_COMMENT}\n\ntext\n\n## E`,
  ].join('\n\n')
  const { items: outline } = await readOutline(text, null, async () => null)
  expect(outline.map((item) => [item.text, item.kind === 'heading' && item.omitted])).toEqual([
    ['A', true],
    ['B', true],
    ['C', true],
    ['D', true],
    ['E', false],
  ])
})

test('the outline follows chapters and knows where things are', async () => {
  const main = '---\na: b\n---\n\n# Book\n\n[toc]\n\n!include [One](ch/1.md)\n\n![Cat](c.png)\n'
  const files: Record<string, string> = {
    '/b/ch/1.md': '[toc]\n\n## One\n\n!include [Two](2.md)\n\n!include [Loop](../main.md)\n',
    '/b/ch/2.md': '### Two\n',
  }
  const { items: outline, imports } = await readOutline(main, '/b/main.md', async (path) => files[path] ?? null)
  const include = main.indexOf('!include')
  expect(outline.map(({ kind, text, offset, chapter }) => [kind, text, offset, chapter])).toEqual([
    ['heading', 'Book', main.indexOf('# Book'), null],
    ['contents', '', main.indexOf('[toc]'), null],
    ['heading', 'One', include, '/b/ch/1.md'],
    ['heading', 'Two', include, '/b/ch/2.md'],
    ['figure', 'Cat', main.indexOf('![Cat]'), null],
  ])
  expect(imports).toEqual([
    {
      label: 'One',
      url: 'ch/1.md',
      from: '/b/main.md',
      problem: null,
      children: [
        { label: 'Two', url: '2.md', from: '/b/ch/1.md', problem: null, children: [] },
        { label: 'Loop', url: '../main.md', from: '/b/ch/1.md', problem: 'loop', children: [] },
      ],
    },
  ])
})

test('export follows the options and keeps the comments', async () => {
  const settings = '---\nmomark:\n  toc-self: true\n  toc-images: true\n---\n\n'
  const text = `${settings}# Book\n\n[toc]\n\n## One\n\nsee ![A cat](c.png)\n\n${OMIT_COMMENT}\n## One\n\n## One\n`
  const { markdown } = await exportSingleFile(text, '/b/m.md', '/b/o.md', async () => null, 'Indice')
  expect(markdown).toBe(
    [
      '# Book\n',
      '## Indice\n',
      '- [Book](#book)\n  - [Indice](#indice)\n  - [One](#one)\n    - [A cat](#figure-a-cat)\n  - [One](#one-2)\n',
      '## One\n',
      'see <span id="figure-a-cat"></span>![A cat](c.png)\n',
      `${OMIT_COMMENT}\n## One\n`,
      '## One\n',
    ].join('\n'),
  )
})
