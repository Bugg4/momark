import { expect, test } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/core/settings'
import { docxImporter } from '../../src/importers/docx'
import { formatOf } from '../../src/importers'
import { writeDocument } from '../../src/importers/write'
import { cell, docx, paragraph as p, picture, run, table } from '../docx'

const convert = async (...body: string[]) => {
  const result = await docxImporter.convert(await docx(...body))
  const markdown = writeDocument({ ...result, settings: DEFAULT_SETTINGS }, (name) => `images/${name}.png`)
  return { ...result, markdown: markdown.trim(), kinds: result.notes.map(({ kind }) => kind) }
}

test('formats are found by extension', () => {
  expect(formatOf('C:\\x\\A.DOCX')?.name).toBe('formatWord')
  expect(formatOf('/x.docx/a.md')).toBeUndefined()
})

test('headings, from styles in any language, based on others, or on the text only', async () => {
  const { markdown, settings } = await convert(
    p('One', { style: 'Titolo1' }),
    p('Body text, in the font of the theme.'),
    p('Two', { style: 'Capitolo' }),
    p(run('Three', '<w:rStyle w:val="Titolo2Carattere"/>')),
    p('', { style: 'Titolo1' }),
  )
  expect(markdown).toBe('# One\n\nBody text, in the font of the theme.\n\n# Two\n\n## Three')
  expect(settings).toEqual({ ...DEFAULT_SETTINGS, font: 'Calibri' })
})

test('the title is above the headings', async () => {
  const { markdown } = await convert(p('Book', { style: 'Titolo' }), p('One', { style: 'Titolo1' }))
  expect(markdown).toBe('# Book\n\n## One')
})

test('headings are guessed when there are no styles', async () => {
  const bold = '<w:b/>'
  const { markdown, kinds } = await convert(
    p(run('Report', '<w:sz w:val="40"/>')),
    p('Some text that is long enough to be the body of this document.'),
    p(run('Part', bold)),
    p(`${run('Not', bold)}${run(' a heading')}`),
    p(run('A bold sentence, that ends like one.', bold)),
  )
  expect(markdown).toBe(
    '# Report\n\nSome text that is long enough to be the body of this document.\n\n## Part\n\n**Not** a heading\n\n**A bold sentence, that ends like one.**',
  )
  expect(kinds).toEqual(['guessedHeadings'])
})

test('the numbers of the headings become the most similar pattern', async () => {
  const { markdown, settings, kinds } = await convert(
    p('Preface', { style: 'Titolo1' }),
    p('One', { style: 'Titolo1', list: [3] }),
    p('Sub', { style: 'Titolo2', list: [3, 1] }),
    p('Two', { style: 'Titolo1', list: [3] }),
  )
  expect(settings.numbering).toEqual({ pattern: 'A.1.2', from: 1 })
  expect(kinds).toEqual([])
  expect(markdown).toBe('<!-- momark: no number -->\n# Preface\n\n# One\n\n## Sub\n\n# Two')
})

test('formats, with tidy ends, and links', async () => {
  const { markdown } = await convert(
    p(`${run('Note:', '<w:b/>')}${run('text ')}${run('strong ', '<w:rStyle w:val="Forte"/>')}${run('and', '<w:i/>')}${run(' x')}${run('2', '<w:vertAlign w:val="superscript"/>')}`),
    p(`<w:hyperlink r:id="rLink">${run('a ')}${run('link', '<w:b/>')}</w:hyperlink>${run(' end', '<w:u w:val="single"/>')}`),
    p(`<w:bookmarkStart w:id="1" w:name="here"/>${run('Place')}`, { style: 'Titolo1' }),
    p(`<w:hyperlink w:anchor="here">${run('there')}</w:hyperlink>${run(', ')}<w:hyperlink w:anchor="gone">${run('nowhere')}</w:hyperlink>`),
    p(`${run('noted')}<w:r><w:footnoteReference w:id="2"/></w:r>`),
    p('Said.', { style: 'Citazione' }),
  )
  expect(markdown).toBe(
    [
      '**Note**:text **strong** *and* x²',
      '[a **link**](https://example.org/a) <ins>end</ins>',
      '# Place',
      '[there](#place), nowhere',
      'noted[^1]',
      '> Said.',
      '[^1]: The note.',
    ].join('\n\n'),
  )
})

test('lists: nested, continued after some text, and typed by hand', async () => {
  const { markdown } = await convert(
    p('a', { list: [1] }),
    p('b', { list: [1, 1] }),
    p('c', { list: [1] }),
    p('one', { list: [2] }),
    p('between'),
    p('two', { list: [2] }),
    p('• typed'),
    p('- dash'),
    p('-not'),
  )
  expect(markdown).toBe('- a\n  - b\n- c\n\n1. one\n\nbetween\n\n2. two\n\n- typed\n- dash\n\n-not')
})

test('tables', async () => {
  const lines = p('x') + p('item', { list: [1] })
  const { markdown, kinds } = await convert(
    table(
      [cell(p(run('Name', '<w:b/>'))), cell(p('N', { align: 'center' })), cell('End')],
      [cell(lines), cell(p('1', { align: 'center' })), cell('')],
      [cell('wide', '<w:gridSpan w:val="2"/>'), cell('z')],
    ),
    table([cell(p('In a frame') + p('Two'))]),
  )
  expect(markdown).toBe(
    [
      '| Name        |  N  | End |',
      '| ----------- | :-: | --- |',
      '| x<br>• item |  1  |     |',
      '| wide        |     | z   |',
      '',
      '> In a frame',
      '>',
      '> Two',
    ].join('\n'),
  )
  expect(kinds).toEqual(['mergedCells'])
})

test('pictures: sized, saved once, beside the text, and without ornaments', async () => {
  const { markdown, images } = await convert(
    p(`${run('see ')}${picture(300, 200, 'A cat')}`),
    p(`${picture(120, 90, '', 'anchor')}${run('beside')}`),
    p(`${picture(12, 12)}${run('bullet')}`),
  )
  expect(images).toHaveLength(1)
  expect(markdown).toBe(
    'see <img src="images/image-1.png" alt="A cat" width="300">\n\n<img src="images/image-1.png" alt="" width="120">\n\nbeside\n\nbullet',
  )
})

test("Word's contents, text boxes and diagrams", async () => {
  const box = (content: string) =>
    `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>${content}</w:txbxContent></w:drawing></mc:Choice>` +
    `<mc:Fallback><w:pict><v:shape><v:textbox><w:txbxContent>${content}</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`
  const diagram =
    '<w:r><w:drawing><wp:inline><wp:extent cx="1" cy="1"/><wp:docPr id="3" name="d"/><a:graphic><a:graphicData uri="x"><dgm:relIds r:dm="rDiagram"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
  const { markdown, settings, kinds } = await convert(
    p('Contents', { style: 'TitoloSommario' }),
    p(`<w:r><w:instrText> TOC \\o "1-1" \\h </w:instrText></w:r>${run('One 1')}`, { style: 'Sommario1' }),
    p('Two 2', { style: 'Sommario1' }),
    p('One', { style: 'Titolo1' }),
    p('Two', { style: 'Titolo2' }),
    p(box(p('in a box'))),
    p(diagram),
  )
  expect(markdown).toBe('[toc]\n\n# One\n\n## Two\n\nin a box\n\n- Whole\n  - Part')
  expect(settings.toc.maxDepth).toBe(1)
  expect(kinds).toEqual(['diagrams'])
})

test('justified, if most of the long paragraphs are', async () => {
  const long = 'Some text that goes on for a while. '.repeat(5)
  const both = p(long, { align: 'both' })
  expect((await convert(both, both, p(long), p('short'))).settings.justify).toBe(true)
  expect((await convert(both, p(long), p(long))).settings.justify).toBe(false)
})

test('other files are refused', async () => {
  await expect(docxImporter.convert(Buffer.from('not a zip'))).rejects.toThrow()
})
