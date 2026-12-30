import { all, child, type Document, type Element, val } from './xml'

export interface ListLevel {
  /** e.g. "decimal", "lowerLetter", "bullet". */
  format: string
  /** e.g. "%1.%2". */
  text: string
  start: number
}

export interface ListPlace {
  list: string
  level: number
}

/** Answers questions about styles, which inherit from each other, and numbering. */
export class Styles {
  private readonly byId = new Map<string, Element>()
  private readonly defaults: Element | undefined
  private readonly defaultParagraph: string | undefined
  private readonly themeFonts: { major?: string; minor?: string } = {}
  private readonly lists = new Map<string, { levels: Map<number, ListLevel>; key: string }>()

  constructor(styles?: Document, numbering?: Document, theme?: Document) {
    for (const style of styles ? all(styles, 'w:style') : []) {
      const id = style.getAttribute('w:styleId') ?? ''
      this.byId.set(id, style)
      if (style.getAttribute('w:type') === 'paragraph' && style.getAttribute('w:default') === '1') {
        this.defaultParagraph = id
      }
    }
    this.defaults = styles && child(all(styles, 'w:docDefaults')[0], 'w:rPrDefault', 'w:rPr')
    if (theme) {
      const font = (name: string) =>
        child(all(theme, name)[0], 'a:latin')?.getAttribute('typeface') || undefined
      this.themeFonts = { major: font('a:majorFont'), minor: font('a:minorFont') }
    }
    if (numbering) this.readLists(numbering)
  }

  private readLists(numbering: Document) {
    const definitions = new Map(all(numbering, 'w:abstractNum').map((e) => [e.getAttribute('w:abstractNumId'), e]))
    for (const num of all(numbering, 'w:num')) {
      const key = val(num, 'w:abstractNumId') ?? ''
      const levels = new Map<number, ListLevel>()
      const read = (level: Element) => {
        levels.set(Number(level.getAttribute('w:ilvl')), {
          format: val(level, 'w:numFmt') ?? 'decimal',
          text: val(level, 'w:lvlText') ?? '',
          start: Number(val(level, 'w:start') ?? 1),
        })
      }
      const definition = definitions.get(key)
      if (definition) all(definition, 'w:lvl').forEach(read)
      let restarts = false
      for (const override of all(num, 'w:lvlOverride')) {
        all(override, 'w:lvl').forEach(read)
        const start = val(override, 'w:startOverride')
        const level = levels.get(Number(override.getAttribute('w:ilvl')))
        if (start !== undefined && level) level.start = Number(start)
        restarts ||= start !== undefined
      }
      const id = num.getAttribute('w:numId') ?? ''
      // Lists with the same definition count together, unless told otherwise.
      this.lists.set(id, { levels, key: restarts ? `num ${id}` : key })
    }
  }

  /** A style and the ones it is based on. */
  private chain(id: string | undefined): Element[] {
    const found: Element[] = []
    for (let next = id; next !== undefined && found.length < 20; ) {
      const style = this.byId.get(next)
      if (!style) break
      found.push(style)
      next = val(style, 'w:basedOn')
    }
    return found
  }

  private paragraphStyles = (paragraph: Element) =>
    this.chain(val(paragraph, 'w:pPr', 'w:pStyle') ?? this.defaultParagraph)

  /** English name of the style, whatever the language of the program. */
  styleName = (paragraph: Element) => (val(this.paragraphStyles(paragraph)[0], 'w:name') ?? '').toLowerCase()

  /** Level of a heading, from 1. */
  headingLevel(paragraph: Element): number | null {
    const own = val(paragraph, 'w:pPr', 'w:outlineLvl')
    if (own !== undefined) return Number(own) < 9 ? Number(own) + 1 : null
    for (const style of this.paragraphStyles(paragraph)) {
      const name = /^heading ([1-9])$/i.exec(val(style, 'w:name') ?? '')
      if (name) return Number(name[1])
      const level = val(style, 'w:pPr', 'w:outlineLvl')
      if (level !== undefined) return Number(level) < 9 ? Number(level) + 1 : null
    }
    return null
  }

  /** Level of the heading whose look a run has: "Heading 2 Char" is the text side of "Heading 2". */
  runHeadingLevel(run: Element): number | null {
    for (const style of this.chain(val(run, 'w:rPr', 'w:rStyle'))) {
      const linked = this.byId.get(val(style, 'w:link') ?? '')
      const level = /^heading ([1-9])$/i.exec(val(linked, 'w:name') ?? '')
      if (level) return Number(level[1])
    }
    return null
  }

  alignment = (paragraph: Element) =>
    [paragraph, ...this.paragraphStyles(paragraph)].map((e) => val(e, 'w:pPr', 'w:jc')).find((value) => value)

  listPlace(paragraph: Element): ListPlace | null {
    const sources = [paragraph, ...this.paragraphStyles(paragraph)]
    for (const source of sources) {
      const list = val(source, 'w:pPr', 'w:numPr', 'w:numId')
      if (list === undefined) continue
      if (list === '0' || !this.lists.has(list)) return null
      const level = sources.map((s) => val(s, 'w:pPr', 'w:numPr', 'w:ilvl')).find((l) => l !== undefined)
      return { list, level: Number(level ?? 0) }
    }
    return null
  }

  listLevel = ({ list, level }: ListPlace): ListLevel | undefined => this.lists.get(list)?.levels.get(level)

  /** Lists with the same key share their counters. */
  listKey = ({ list }: ListPlace) => this.lists.get(list)?.key ?? list

  /** First value of a property among a run, its style, its paragraph's styles and the defaults. */
  private runProperty<T>(run: Element, paragraph: Element, read: (properties: Element) => T | undefined) {
    const own = child(run, 'w:rPr')
    const styles = [...this.chain(val(own, 'w:rStyle')), ...this.paragraphStyles(paragraph)]
    for (const source of [own, ...styles.map((style) => child(style, 'w:rPr')), this.defaults]) {
      const value = source && read(source)
      if (value !== undefined) return value
    }
    return undefined
  }

  font = (run: Element, paragraph: Element) =>
    this.runProperty(run, paragraph, (properties) => {
      const fonts = child(properties, 'w:rFonts')
      const theme = fonts?.getAttribute('w:asciiTheme') ?? fonts?.getAttribute('w:hAnsiTheme')
      if (theme) return theme.startsWith('major') ? this.themeFonts.major : this.themeFonts.minor
      return fonts?.getAttribute('w:ascii') || fonts?.getAttribute('w:hAnsi') || undefined
    })

  /** In points. */
  size = (run: Element, paragraph: Element) =>
    this.runProperty(run, paragraph, (properties) => {
      const size = Number(val(properties, 'w:sz'))
      return size ? size / 2 : undefined
    }) ?? 10

  /** Whether a run has a property such as "w:b", on its own or from a style. */
  has = (name: string, run: Element, paragraph: Element) =>
    this.runProperty(run, paragraph, (properties) => {
      const property = child(properties, name)
      return property && !['0', 'false', 'off'].includes(property.getAttribute('w:val') ?? '')
    }) ?? false
}
