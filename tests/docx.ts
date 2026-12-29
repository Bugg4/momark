import JSZip from 'jszip'

/** Builds small Word documents out of the pieces that matter to the importer. */
const NAMESPACES = Object.entries({
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  dgm: 'http://schemas.openxmlformats.org/drawingml/2006/diagram',
  v: 'urn:schemas-microsoft-com:vml',
  o: 'urn:schemas-microsoft-com:office:office',
})
  .map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`)
  .join(' ')

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==',
  'base64',
)

export const run = (text: string, properties = '') =>
  `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`

interface ParagraphOptions {
  style?: string
  list?: [id: number, level?: number]
  align?: string
}
export const paragraph = (content: string, { style, list, align }: ParagraphOptions = {}) =>
  `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${
    list ? `<w:numPr><w:ilvl w:val="${list[1] ?? 0}"/><w:numId w:val="${list[0]}"/></w:numPr>` : ''
  }${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${content.startsWith('<') ? content : run(content)}</w:p>`

export const cell = (content: string, properties = '') =>
  `<w:tc><w:tcPr>${properties}</w:tcPr>${content.startsWith('<') ? content : paragraph(content)}</w:tc>`
export const table = (...rows: string[][]) =>
  `<w:tbl><w:tblPr/>${rows.map((cells) => `<w:tr>${cells.join('')}</w:tr>`).join('')}</w:tbl>`

export const picture = (width: number, height: number, alt = '', kind: 'inline' | 'anchor' = 'inline') =>
  `<w:r><w:drawing><wp:${kind}><wp:extent cx="${width * 9525}" cy="${height * 9525}"/><wp:docPr id="1" name="x" descr="${alt}"/>` +
  `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill>` +
  `<a:blip r:embed="rImage"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:${kind}></w:drawing></w:r>`

const style = (id: string, name: string, more = '', type = 'paragraph') =>
  `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>${more}</w:style>`
const STYLES = [
  '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>',
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normale"><w:name w:val="Normal"/></w:style>',
  style('Titolo', 'Title'),
  style('Titolo1', 'heading 1', '<w:rPr><w:b/><w:rFonts w:ascii="Arial"/></w:rPr>'),
  style('Titolo2', 'heading 2'),
  style('Capitolo', 'My chapter', '<w:basedOn w:val="Titolo1"/>'),
  style('Titolo2Carattere', 'Heading 2 Char', '<w:link w:val="Titolo2"/>', 'character'),
  style('Forte', 'Strong', '<w:rPr><w:b/></w:rPr>', 'character'),
  style('Citazione', 'Quote'),
  style('Sommario1', 'toc 1'),
  style('TitoloSommario', 'TOC Heading', '<w:basedOn w:val="Titolo1"/>'),
].join('')

const level = (index: number, format: string, text: string) =>
  `<w:lvl w:ilvl="${index}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/></w:lvl>`
const list = (id: number, ...levels: string[]) =>
  `<w:abstractNum w:abstractNumId="${id}">${levels.join('')}</w:abstractNum>`
const NUMBERING =
  list(1, level(0, 'bullet', '•'), level(1, 'bullet', 'o')) +
  list(2, level(0, 'decimal', '%1.')) +
  list(3, level(0, 'upperLetter', '%1.'), level(1, 'decimal', '%1.%2')) +
  [1, 2, 3].map((id) => `<w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`).join('')

const TYPES = 'application/vnd.openxmlformats-officedocument.wordprocessingml'
const RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const relations = (...items: [id: string, type: string, target: string, mode?: string][]) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
    .map(([id, type, target, mode]) => {
      const external = mode ? ` TargetMode="${mode}"` : ''
      return `<Relationship Id="${id}" Type="${RELATION}/${type}" Target="${target}"${external}/>`
    })
    .join('')}</Relationships>`

export async function docx(...body: string[]): Promise<Buffer> {
  const zip = new JSZip()
  const xml = (name: string, content: string) =>
    zip.file(`word/${name}.xml`, `<w:${name === 'theme' ? '' : name} ${NAMESPACES}>${content}</w:${name}>`)
  zip.file(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${TYPES}.document.main+xml"/></Types>`,
  )
  zip.file('_rels/.rels', relations(['r1', 'officeDocument', 'word/document.xml']))
  zip.file(
    'word/_rels/document.xml.rels',
    relations(
      ['rStyles', 'styles', 'styles.xml'],
      ['rNumbering', 'numbering', 'numbering.xml'],
      ['rNotes', 'footnotes', 'footnotes.xml'],
      ['rImage', 'image', 'media/image1.png'],
      ['rLink', 'hyperlink', 'https://example.org/a', 'External'],
      ['rDiagram', 'diagramData', 'diagrams/data1.xml'],
    ),
  )
  xml('document', `<w:body>${body.join('')}</w:body>`)
  xml('styles', STYLES)
  xml('numbering', NUMBERING)
  xml('footnotes', `<w:footnote w:id="2">${paragraph('The note.')}</w:footnote>`)
  zip.file(
    'word/theme/theme1.xml',
    `<a:theme ${NAMESPACES}><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:theme>`,
  )
  const point = (id: string, text: string) =>
    `<dgm:pt modelId="${id}"><dgm:t><a:p><a:r><a:t>${text}</a:t></a:r></a:p></dgm:t></dgm:pt>`
  zip.file(
    'word/diagrams/data1.xml',
    `<dgm:dataModel ${NAMESPACES}><dgm:pt modelId="0" type="doc"/>${point('1', 'Whole')}${point('2', 'Part')}` +
      `<dgm:cxn srcId="0" destId="1" srcOrd="0"/><dgm:cxn srcId="1" destId="2" srcOrd="0"/></dgm:dataModel>`,
  )
  zip.file('word/media/image1.png', PIXEL)
  return zip.generateAsync({ type: 'nodebuffer' })
}
