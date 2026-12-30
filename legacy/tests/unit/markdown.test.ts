import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { describe, expect, test } from 'vitest'
import { remarkDirectives } from '../../src/core/directives'
import { exportSingleFile } from '../../src/core/export'
import { splitFrontMatter } from '../../src/core/frontmatter'
import { rebaseMarkdown } from '../../src/core/rebase'

const types = (markdown: string) => {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown)
  remarkDirectives()(tree)
  return tree.children.map((node) => ({
    type: node.type,
    source: node.position && markdown.slice(node.position.start.offset, node.position.end.offset),
  }))
}

describe('directives', () => {
  test('one per line, with source positions', () => {
    expect(types('# T\n\n[toc]\n\n!include [A b](a%20b.md)\n')).toEqual([
      { type: 'heading', source: '# T' },
      { type: 'toc', source: '[toc]' },
      { type: 'include', source: '!include [A b](a%20b.md)' },
    ])
  })
  test('consecutive lines and mixed text', () => {
    expect(types('intro\n!include [A](a.md)\n!include [B](b.md)\nend')).toEqual([
      { type: 'paragraph', source: 'intro' },
      { type: 'include', source: '!include [A](a.md)' },
      { type: 'include', source: '!include [B](b.md)' },
      { type: 'paragraph', source: 'end' },
    ])
  })
  test('is not triggered inside text, code or lists', () => {
    const only = (markdown: string) => types(markdown).map((node) => node.type)
    expect(only('see !include [A](a.md)')).toEqual(['paragraph'])
    expect(only('!include [A](a.md) now')).toEqual(['paragraph'])
    expect(only('```\n!include [A](a.md)\n```')).toEqual(['code'])
    expect(only('- [toc]')).toEqual(['list'])
    expect(only('![A](a.png)')).toEqual(['paragraph'])
  })
})

test('front matter', () => {
  expect(splitFrontMatter('---\ntitle: x\n---\n\n# A')).toEqual({ frontMatter: '---\ntitle: x\n---\n\n', body: '# A' })
  expect(splitFrontMatter('---\n\ntext\n\n---\n').frontMatter).toBe('')
  expect(splitFrontMatter('# A').body).toBe('# A')
})

describe('export', () => {
  const run = (files: Record<string, string>, target = '/book/out.md') =>
    exportSingleFile(files['/book/main.md']!, '/book/main.md', target, async (path) => files[path] ?? null)

  test('merges nested chapters, contents, pictures and links', async () => {
    const { markdown, problems } = await run({
      '/book/main.md': '---\ntitle: T\n---\n\n# Libro\n\n[toc]\n\n!include [Uno](ch/1.md)\n\nfine\n',
      '/book/ch/1.md': '---\nx: y\n---\n[toc]\n\n## Uno\n\n![p](img/a%20b.png) [due](2.md) [web](https://x.it)\n\n!include [Due](2.md)\n',
      '/book/ch/2.md': '## Uno\n\n### Più **giù**\n',
    })
    expect(problems).toEqual([])
    expect(markdown).toBe(
      [
        '---\ntitle: T\n---\n',
        '# Libro\n',
        '- [Libro](#libro)\n  - [Uno](#uno)\n  - [Uno](#uno-1)\n    - [Più giù](#più-giù)\n',
        '## Uno\n',
        '![p](ch/img/a%20b.png) [due](ch/2.md) [web](https://x.it)\n',
        '## Uno\n',
        '### Più **giù**\n',
        'fine\n',
      ].join('\n'),
    )
  })

  test('reports loops and missing files but leaves a link', async () => {
    const { markdown, problems } = await run({
      '/book/main.md': '!include [A](a.md)\n\n!include [No](no.md)\n',
      '/book/a.md': 'testo\n\n!include [Main](main.md)\n',
    })
    expect(problems).toEqual([
      { url: 'main.md', reason: 'loop' },
      { url: 'no.md', reason: 'missing' },
    ])
    expect(markdown).toBe('testo\n\n[Main](main.md)\n\n[No](no.md)\n')
  })

  test('the same chapter may be included twice, and footnotes do not clash', async () => {
    const { markdown, problems } = await run({
      '/book/main.md': '!include [A](a.md)\n\n!include [A](a.md)\n\n!include [B](b.md)\n',
      '/book/a.md': 'a[^1]\n\n[^1]: nota a\n',
      '/book/b.md': 'b[^1] [x]\n\n[^1]: nota b\n\n[x]: https://x.it\n',
    })
    expect(problems).toEqual([])
    expect(markdown).toBe(
      'a[^1]\n\na[^2]\n\nb[^3] [x]\n\n[x]: https://x.it\n\n[^1]: nota a\n\n[^2]: nota a\n\n[^3]: nota b\n',
    )
  })
})

test('export numbers the notes in the order of the text, and lists them at the end', async () => {
  const files: Record<string, string> = {
    '/m.md': 'one[^b] two[^9]\n\n[^9]: Nine.\n\n[^b]: Named[^in].\n\n[^in]: Inner.\n\n[^z]: Unused.\n\n!include [C](c.md)\n\nend[^b]\n',
    '/c.md': 'chapter[^1]\n\n[^1]: Of the chapter.\n',
  }
  const { markdown } = await exportSingleFile(files['/m.md']!, '/m.md', '/o.md', async (path) => files[path]!)
  expect(markdown).toBe(
    'one[^1] two[^2]\n\nchapter[^3]\n\nend[^1]\n\n[^1]: Named[^4].\n\n[^2]: Nine.\n\n[^3]: Of the chapter.\n\n[^4]: Inner.\n\n[^5]: Unused.\n',
  )
})

test('save as elsewhere keeps files reachable and other text untouched', () => {
  const source = '* a   *b*\n\n!include [Uno](ch/1.md)\n\n[![i](i.png)](i.png) <https://x.it>\n\n[r]: ch/2.md#x\n'
  expect(rebaseMarkdown(source, '/a/main.md', '/a/new/main.md')).toBe(
    '* a   *b*\n\n!include [Uno](../ch/1.md)\n\n[![i](../i.png)](../i.png) <https://x.it>\n\n[r]: ../ch/2.md#x\n',
  )
})
