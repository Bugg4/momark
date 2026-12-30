import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { redo, undo } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { openSearchPanel } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import { INCLUDE_KEYWORD } from '../../core/directives'
import type { ImportNode } from '../../core/imports'
import { splitFrontMatter } from '../../core/frontmatter'
import { OMIT_COMMENT } from '../../core/omissions'
import { type OutlineItem, readOutline } from '../../core/outline'
import { baseName, encodeUrl } from '../../core/paths'
import { type DocumentSettings, readSettings, writeSettings } from '../../core/settings'
import { placeToSource, sourceToPlace } from '../../core/places'
import { selectEntries, type TocEntry } from '../../core/toc'
import type { PickedFile, Position } from '../../shared/api'
import { t } from '../i18n'
import { flash } from './flash'
import type { DocumentEditor, EditorHost, MenuItem } from './types'

/** Uses the colours of app.css, so it follows light and dark mode. */
const colours = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url, tags.atom], color: 'var(--accent)' },
  { tag: [tags.processingInstruction, tags.quote, tags.meta, tags.comment], color: 'var(--muted)' },
])

/** CodeMirror's own texts, mostly of its find bar. */
const ITALIAN = {
  Find: 'Trova',
  Replace: 'Sostituisci con',
  next: 'successivo',
  previous: 'precedente',
  all: 'tutti',
  'match case': 'maiuscole/minuscole',
  'by word': 'parole intere',
  regexp: 'espressione regolare',
  replace: 'sostituisci',
  'replace all': 'sostituisci tutto',
  close: 'chiudi',
  'current match': 'risultato attuale',
  'on line': 'alla riga',
  'replaced match on line $': 'sostituito alla riga $',
  'replaced $ matches': '$ sostituzioni',
  'Go to line': 'Vai alla riga',
  go: 'vai',
  'Fold line': 'Comprimi',
  'Unfold line': 'Espandi',
  'Folded lines': 'Righe compresse',
  'Unfolded lines': 'Righe espanse',
  to: 'a',
  'folded code': 'testo compresso',
  unfold: 'espandi',
  'Selection deleted': 'Selezione eliminata',
  'Control character': 'Carattere di controllo',
}

/** Reading a whole document takes a moment: wait for a pause in the typing. */
const OUTLINE_DELAY = 200

const markdownLink = ({ name, url }: PickedFile) => `[${name.replace(/([\\[\]])/g, '\\$1')}](${url})`

/** Plain Markdown source, with syntax colours. */
export class SourceEditor implements DocumentEditor {
  private readonly view: EditorView
  private saved: EditorState['doc']
  private outline: OutlineItem[] = []
  private imports: ImportNode[] = []
  private entries: TocEntry<OutlineItem>[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  private run = 0

  constructor(
    parent: HTMLElement,
    text: string,
    private readonly host: EditorHost,
  ) {
    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: text,
        extensions: [
          basicSetup,
          syntaxHighlighting(colours),
          markdown({ base: markdownLanguage }),
          EditorView.lineWrapping,
          EditorState.phrases.of(window.momark.locale === 'it' ? ITALIAN : {}),
          EditorView.contentAttributes.of({ spellcheck: 'true' }),
          EditorView.domEventHandlers({
            drop: (event, view) => {
              const files = [...(event.dataTransfer?.files ?? [])]
              if (!files.length) return false
              event.preventDefault()
              host.onDropFiles(files, view.posAtCoords({ x: event.clientX, y: event.clientY }, false))
              return true
            },
          }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return
            host.onChange()
            // Until it is read again, keep the entries on their headings.
            for (const item of this.outline) item.offset = update.changes.mapPos(item.offset, 1)
            clearTimeout(this.timer)
            this.timer = setTimeout(this.refreshChapters, OUTLINE_DELAY)
          }),
        ],
      }),
    })
    this.view.contentDOM.addEventListener('mouseup', ({ button }) => {
      const { main } = this.view.state.selection
      if (button || !main.empty) return
      const { from, to } = this.view.state.doc.lineAt(main.head)
      const index = this.entries.findIndex(
        ({ item }) => item.kind === 'heading' && !item.chapter && item.offset >= from && item.offset <= to,
      )
      if (index >= 0) host.onHeadingClick(index)
    })
    this.saved = this.view.state.doc
    void this.refreshChapters()
  }

  getText = () => this.view.state.doc.toString()
  isChanged = () => !this.view.state.doc.eq(this.saved)
  markSaved = () => void (this.saved = this.view.state.doc)
  focus = () => this.view.focus()
  resume = () => this.focus()
  undo = () => void undo(this.view)
  redo = () => void redo(this.view)

  getPosition(): Position {
    const text = this.getText()
    const page = this.view.scrollDOM.getBoundingClientRect()
    const { head } = this.view.state.selection.main
    const y = this.view.coordsAtPos(head)?.top
    const visible = y !== undefined && y >= page.top && y < page.bottom
    const first = this.view.posAtCoords({ x: page.left + page.width / 2, y: page.top + 4 }, false)
    const anchor = visible ? head : this.view.state.doc.lineAt(first).from
    return {
      cursor: sourceToPlace(text, head),
      anchor: sourceToPlace(text, anchor),
      top: (this.view.coordsAtPos(anchor)?.top ?? page.top) - page.top,
    }
  }

  restorePosition({ cursor, anchor, top }: Position) {
    const text = this.getText()
    this.view.dispatch({
      selection: { anchor: placeToSource(text, cursor) },
      effects: EditorView.scrollIntoView(placeToSource(text, anchor), { y: 'start', yMargin: top }),
    })
  }

  destroy() {
    clearTimeout(this.timer)
    this.run++
    this.view.destroy()
  }

  refreshChapters = async () => {
    const run = ++this.run
    const doc = this.view.state.doc
    const outline = await readOutline(this.getText(), this.host.getPath(), window.momark.readChapter)
    // Changed meanwhile: the timer is running again.
    if (run !== this.run || doc !== this.view.state.doc) return
    this.imports = outline.imports
    this.outline = outline.items.map((item) => (item.kind === 'contents' ? { ...item, text: t('toc') } : item))
    this.refreshOutline()
  }

  private refreshOutline() {
    const settings = readSettings(splitFrontMatter(this.getText()).frontMatter)
    this.entries = selectEntries(this.outline, settings.toc)
    this.host.onOutline({
      entries: this.entries.map(({ kind, text, number, depth }) => ({ kind, text, number, depth })),
      imports: this.imports,
      settings,
      levels: this.outline.flatMap((item) => (item.kind === 'heading' ? [item.depth] : [])),
    })
  }

  setSettings(settings: DocumentSettings) {
    const { frontMatter } = splitFrontMatter(this.getText())
    const insert = writeSettings(frontMatter, settings)
    this.view.dispatch({ changes: { from: 0, to: frontMatter.length, insert } })
  }

  reveal(index: number) {
    const entry = this.entries[index]
    if (!entry) return
    this.view.dispatch({
      selection: { anchor: entry.item.offset },
      effects: EditorView.scrollIntoView(entry.item.offset, { y: 'start', yMargin: 20 }),
    })
    this.focus()
    // Once the line is on the page.
    this.view.requestMeasure({
      read: (view) => view.domAtPos(entry.item.offset).node,
      write: (node) => {
        const line = (node instanceof Element ? node : node.parentElement)?.closest('.cm-line')
        if (line) flash(line)
      },
    })
  }

  menuFor = () => []

  menuForEntry(index: number): MenuItem[] {
    const item = this.entries[index]?.item
    if (item?.kind !== 'heading') return []
    const { chapter } = item
    if (chapter) {
      const url = encodeUrl(baseName(chapter))
      return [{ label: t('editChapter'), run: () => window.momark.openLink(url, chapter) }]
    }
    const run = () => {
      // Inside a quote or a list, repeat what comes before the heading.
      const line = this.view.state.doc.lineAt(item.offset)
      const prefix = line.text.slice(0, item.offset - line.from).replace(/[^\s>]/g, ' ')
      this.view.dispatch({ changes: { from: item.offset, insert: `${OMIT_COMMENT}\n${prefix}` } })
    }
    return [{ label: t('tocExclude'), run }]
  }

  insertToc = () => this.insertBlock('[toc]')
  insertIncludes = (files: PickedFile[]) =>
    this.insertBlock(files.map((file) => INCLUDE_KEYWORD + markdownLink(file)).join('\n\n'))

  insertImage(file: PickedFile) {
    this.view.dispatch(this.view.state.replaceSelection(`!${markdownLink(file)}`))
    this.focus()
  }

  insertImages(files: PickedFile[], at: number) {
    const from = Math.min(at, this.view.state.doc.length)
    const insert = files.map((file) => `!${markdownLink(file)}`).join('\n\n')
    this.view.dispatch({ changes: { from, insert }, selection: { anchor: from + insert.length } })
    this.focus()
  }

  find() {
    this.focus()
    openSearchPanel(this.view)
  }

  /** Insert below the current line, separated by blank lines. */
  private insertBlock(block: string) {
    const { doc, selection } = this.view.state
    const line = doc.lineAt(selection.main.head)
    const empty = !line.text.trim()
    const previous = line.number > 1 ? doc.line(line.number - 1).text.trim() : ''
    const next = line.number < doc.lines ? doc.line(line.number + 1).text.trim() : ''
    const before = empty ? (previous ? '\n' : '') : '\n\n'
    const insert = before + block + (next ? '\n' : '') + (line.number === doc.lines ? '\n' : '')
    const from = empty ? line.from : line.to
    this.view.dispatch({
      changes: { from, to: line.to, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
    })
    this.focus()
  }
}
