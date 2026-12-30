// The Word files of the tests of the other version, and what it makes of them, for src/docx/docx_tests.blood.
// Run from legacy/, which has the libraries:
//   node --input-type=module -e "import { runnerImport } from 'vite'; await runnerImport('../tools/docx-samples.mjs')"
// With SOURCES (files, separated by :) and TARGET it converts other documents instead, to compare.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { docxImporter } from '../legacy/src/importers/docx/index.ts'
import { writeDocument } from '../legacy/src/importers/write.ts'
import { cell, docx, paragraph as p, picture, run, table } from '../legacy/tests/docx.ts'

const bold = '<w:b/>'
const long = 'Some text that goes on for a while. '.repeat(5)
const both = p(long, { align: 'both' })
const box = (content) =>
  `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>${content}</w:txbxContent></w:drawing></mc:Choice>` +
  `<mc:Fallback><w:pict><v:shape><v:textbox><w:txbxContent>${content}</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`
const diagram =
  '<w:r><w:drawing><wp:inline><wp:extent cx="1" cy="1"/><wp:docPr id="3" name="d"/><a:graphic><a:graphicData uri="x"><dgm:relIds r:dm="rDiagram"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
const field = (code, text) =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>${code}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run(text)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`

const samples = {
  headings: [p('One', { style: 'Titolo1' }), p('Body text, in the font of the theme.'), p('Two', { style: 'Capitolo' }), p(run('Three', '<w:rStyle w:val="Titolo2Carattere"/>')), p('', { style: 'Titolo1' })],
  title: [p('Book', { style: 'Titolo' }), p('One', { style: 'Titolo1' })],
  guessed: [p(run('Report', '<w:sz w:val="40"/>')), p('Some text that is long enough to be the body of this document.'), p(run('Part', bold)), p(`${run('Not', bold)}${run(' a heading')}`), p(run('A bold sentence, that ends like one.', bold))],
  numbers: [p('Preface', { style: 'Titolo1' }), p('One', { style: 'Titolo1', list: [3] }), p('Sub', { style: 'Titolo2', list: [3, 1] }), p('Two', { style: 'Titolo1', list: [3] })],
  formats: [
    p(`${run('Note:', bold)}${run('text ')}${run('strong ', '<w:rStyle w:val="Forte"/>')}${run('and', '<w:i/>')}${run(' x')}${run('2', '<w:vertAlign w:val="superscript"/>')}`),
    p(`<w:hyperlink r:id="rLink">${run('a ')}${run('link', bold)}</w:hyperlink>${run(' end', '<w:u w:val="single"/>')}`),
    p(`<w:bookmarkStart w:id="1" w:name="here"/>${run('Place')}`, { style: 'Titolo1' }),
    p(`<w:hyperlink w:anchor="here">${run('there')}</w:hyperlink>${run(', ')}<w:hyperlink w:anchor="gone">${run('nowhere')}</w:hyperlink>`),
    p(`${run('noted')}<w:r><w:footnoteReference w:id="2"/></w:r>`),
    p('Said.', { style: 'Citazione' }),
    p(field(' HYPERLINK "https://example.org/b" ', 'a field')),
    p(`${run('one')}<w:r><w:br/></w:r>${run('two', '<w:caps/>')}`),
    p('1. a * star, a [bracket] and # sign'),
  ],
  lists: [p('a', { list: [1] }), p('b', { list: [1, 1] }), p('c', { list: [1] }), p('one', { list: [2] }), p('between'), p('two', { list: [2] }), p('• typed'), p('- dash'), p('-not')],
  tables: [
    table(
      [cell(p(run('Name', bold))), cell(p('N', { align: 'center' })), cell('End')],
      [cell(p('x') + p('item', { list: [1] })), cell(p('1', { align: 'center' })), cell('')],
      [cell('wide', '<w:gridSpan w:val="2"/>'), cell('z')],
    ),
    table([cell('a|b'), cell('tall', '<w:vMerge w:val="restart"/>')], [cell('c'), cell('', '<w:vMerge/>')]),
    table([cell(p('In a frame') + p('Two'))]),
  ],
  pictures: [p(`${run('see ')}${picture(300, 200, 'A cat')}`), p(`${picture(120, 90, '', 'anchor')}${run('beside')}`), p(`${picture(12, 12)}${run('bullet')}`)],
  contents: [
    p('Contents', { style: 'TitoloSommario' }),
    p(`<w:r><w:instrText> TOC \\o "1-1" \\h </w:instrText></w:r>${run('One 1')}`, { style: 'Sommario1' }),
    p('Two 2', { style: 'Sommario1' }), p('One', { style: 'Titolo1' }), p('Two', { style: 'Titolo2' }), p(box(p('in a box'))), p(diagram),
  ],
  justified: [both, both, p(long), p('short')],
}

const { SOURCES, TARGET } = process.env
const folder = TARGET ? pathToFileURL(`${TARGET}/`) : new URL('../testdata/docx/', pathToFileURL(`${process.cwd()}/`))
mkdirSync(folder, { recursive: true })

async function write(name, file) {
  const result = await docxImporter.convert(file)
  const pictures = result.images.map(({ name }) => name)
  const text = writeDocument(result, (image) => `momark-picture-${pictures.indexOf(image) + 1}.`)
  const notes = result.notes.map(({ kind, count }) => `${kind} ${count}`).join('\n')
  writeFileSync(new URL(`${name}.md`, folder), text)
  writeFileSync(new URL(`${name}.notes`, folder), notes)
}

if (SOURCES) {
  for (const path of SOURCES.split(':')) await write(basename(path, '.docx').replaceAll(' ', '-'), readFileSync(path))
} else {
  for (const [name, body] of Object.entries(samples)) {
    const file = await docx(...body)
    writeFileSync(new URL(`${name}.docx`, folder), file)
    await write(name, file)
  }
}
