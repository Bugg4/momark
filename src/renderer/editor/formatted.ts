import {
  commandsCtx,
  defaultValueCtx,
  Editor,
  editorViewCtx,
  editorViewOptionsCtx,
  preserveSourceCtx,
  remarkStringifyOptionsCtx,
  rootCtx,
} from '@milkdown/kit/core'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { history } from '@milkdown/kit/plugin/history'
import { trailing } from '@milkdown/kit/plugin/trailing'
import {
  commonmark,
  createCodeBlockCommand,
  imageSchema,
  insertHrCommand,
  insertImageCommand,
  removeLinkCommand,
  remarkPreserveEmptyLinePlugin,
  setLinkCommand,
  toggleBlockquoteCommand,
  toggleBulletListCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleOrderedListCommand,
  toggleStrongCommand,
  turnIntoTextCommand,
  wrapInHeadingCommand,
} from '@milkdown/kit/preset/commonmark'
import {
  addColAfterCommand,
  addRowAfterCommand,
  getGfmFormat,
  gfm,
  insertTableCommand,
  toggleStrikethroughCommand,
  toggleTaskListCommand,
} from '@milkdown/kit/preset/gfm'
import { dropCursor } from '@milkdown/kit/prose/dropcursor'
import { redo, undo } from '@milkdown/kit/prose/history'
import { Fragment, type MarkType, type Node, Slice } from '@milkdown/kit/prose/model'
import { dropPoint } from '@milkdown/kit/prose/transform'
import { type Command, type EditorState, NodeSelection, Selection, TextSelection } from '@milkdown/kit/prose/state'
import { deleteColumn, deleteRow, deleteTable, isInTable, selectedRect } from '@milkdown/kit/prose/tables'
import type { EditorView } from '@milkdown/kit/prose/view'
import { $prose, $view, getMarkdown } from '@milkdown/kit/utils'
import { splitFrontMatter } from '../../core/frontmatter'
import { type DocumentSettings, readSettings, writeSettings } from '../../core/settings'
import { STRINGIFY_OPTIONS } from '../../core/style'
import type { PickedFile, Position } from '../../shared/api'
import { t } from '../i18n'
import { behaviour, openLink } from './behaviour'
import { Finder } from './find'
import { addNote, canAddNote, changeNote, noteText, removeNote } from './footnotes'
import { Justifier, justifyBreaks } from './justify'
import { headingNumbers, showNumbers } from './numbers'
import { openChapterAt } from './chapters'
import { breaksRemark, directivesRemark, imagesRemark, includeSchema, tocInputRule, tocSchema } from './directives'
import { ghosts } from './ghosts'
import { ImageView, imageWithSizeSchema, setImage } from './images'
import { ChapterView, LiveViews, TocView } from './node-views'
import { omissionsRemark, omittableHeadingSchema } from './omissions'
import { CHAPTER_NOTES, noteNumbers, showNotes } from './notes'
import { getPosition, restorePosition } from './places'
import { fittableTableSchema, tablesRemark } from './tables'
import { toggleUnderline, underlineInputRule, underlineRemark, underlineSchema } from './underline'
import type { Alignment, DocumentEditor, EditorHost, FormatAction, FormatState, MenuItem } from './types'

const hasMark = ({ doc, selection, storedMarks }: EditorState, type: MarkType) => {
  const { empty, from, to, $from } = selection
  return empty ? Boolean(type.isInSet(storedMarks ?? $from.marks())) : doc.rangeHasMark(from, to, type)
}

/** The WYSIWYG editor: Milkdown plus imported chapters and a live table of contents. */
export class FormattedEditor implements DocumentEditor {
  readonly finder: Finder
  private saved: Node
  private savedHeader: string
  private stopSettling = () => {}

  private constructor(
    private readonly editor: Editor,
    private readonly view: EditorView,
    private readonly live: LiveViews,
    private readonly justifier: Justifier,
    private readonly host: EditorHost,
    /** What scrolls. */
    private readonly page: HTMLElement,
    /** YAML front matter is kept aside. */
    private readonly header: { text: string },
  ) {
    this.saved = view.state.doc
    this.savedHeader = header.text
    this.finder = new Finder(view, page)
  }

  static async create(parent: HTMLElement, text: string, host: EditorHost): Promise<FormattedEditor> {
    const { frontMatter, body } = splitFrontMatter(text)
    let view: EditorView | null = null
    const header = { text: frontMatter }
    let justifier: Justifier | undefined
    const live = new LiveViews(
      () => view?.dom ?? null,
      host,
      () => readSettings(header.text),
      (numbers) => view && showNumbers(view, numbers),
      () => {
        // Numbers of another width change the lines they are in.
        if (view && showNotes(view)) justifier?.reset()
        justifier?.update()
      },
    )
    const notify = () => {
      if (!view) return
      live.updateTocs()
      host.onChange()
      host.onFormat(self.format())
    }

    const editor = Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, parent)
        ctx.set(defaultValueCtx, body)
        ctx.set(preserveSourceCtx, true)
        ctx.update(remarkStringifyOptionsCtx, (options) => ({
          ...options,
          ...STRINGIFY_OPTIONS,
          handlers: { ...options.handlers, ...STRINGIFY_OPTIONS.handlers },
        }))
        ctx.set(editorViewOptionsCtx, {
          attributes: { class: 'document', spellcheck: 'true', 'aria-label': t('viewDocument') },
        })
      })
      .use(directivesRemark)
      .use(omissionsRemark)
      .use(tablesRemark)
      .use(breaksRemark)
      .use(underlineRemark)
      .use(imagesRemark)
      // Without this plugin, empty lines are not written as <br /> tags.
      .use(commonmark.filter((plugin) => !remarkPreserveEmptyLinePlugin.includes(plugin as never)))
      .use(gfm)
      .use(imageWithSizeSchema)
      .use(omittableHeadingSchema)
      .use(fittableTableSchema)
      .use(underlineSchema)
      .use(underlineInputRule)
      .use([includeSchema, tocSchema, tocInputRule].flat())
      .use($view(includeSchema.node, (ctx) => (node) => new ChapterView(ctx, node, live)))
      .use($view(tocSchema.node, () => () => new TocView(live)))
      .use($view(imageSchema.node, () => (node, view, getPos) => new ImageView(node, view, getPos, host.getPath)))
      .use(behaviour(host, notify))
      .use(ghosts)
      .use(headingNumbers)
      .use(noteNumbers)
      .use(justifyBreaks)
      // Where what is being dragged would land.
      .use($prose(() => dropCursor({ width: 3, color: false, class: 'drop-cursor' })))
      .use(history)
      .use(clipboard)
      .use(trailing)

    try {
      await editor.create()
    } catch (error) {
      await editor.destroy().catch(() => {})
      parent.replaceChildren()
      throw error
    }
    view = editor.ctx.get(editorViewCtx)
    justifier = new Justifier(view, () => readSettings(header.text).justify, live.updateTocs)
    // Not on click: the first press redraws formatted text, and the click would be lost.
    view.dom.addEventListener('mouseup', ({ target, button }) => {
      const heading = (target as Element).closest('h1, h2, h3, h4, h5, h6')
      // Those of chapters open the chapter. Selecting text is not a click.
      if (button || !heading || heading.closest('.chapter') || !getSelection()?.isCollapsed) return
      const index = live.indexOf(heading)
      if (index >= 0) host.onHeadingClick(index)
    })
    const self = new FormattedEditor(editor, view, live, justifier, host, parent, header)
    live.updateTocs()
    host.onFormat(self.format())
    return self
  }

  getText = () => this.header.text + this.editor.action(getMarkdown())
  isChanged = () => this.header.text !== this.savedHeader || !this.view.state.doc.eq(this.saved)
  markSaved = () => {
    this.saved = this.view.state.doc
    this.savedHeader = this.header.text
  }
  setSettings(settings: DocumentSettings) {
    this.header.text = writeSettings(this.header.text, settings)
    this.host.onChange()
    this.live.updateTocs()
  }
  focus = () => this.view.focus()
  resume() {
    // A chapter is selected by the click that opened it: typing would replace it.
    const { selection, doc, tr } = this.view.state
    if (selection instanceof NodeSelection && selection.node.type.name === 'include') {
      const text = Selection.findFrom(doc.resolve(selection.to), 1, true)
      const place = text ?? Selection.findFrom(doc.resolve(selection.from), -1, true)
      if (place) this.view.dispatch(tr.setSelection(place))
    }
    this.focus()
  }
  undo = () => this.run(undo)
  redo = () => this.run(redo)
  refreshChapters = () => this.live.refreshChapters()
  reveal = (index: number) => this.live.reveal(index)

  menuForEntry(index: number): MenuItem[] {
    const element = this.live.elementOf(index)
    if (!element) return []
    const chapter = element.closest<HTMLElement>('.chapter')
    return chapter ? this.chapterMenu(element, chapter) : this.elementMenu(element)
  }

  menuFor(target: Element): MenuItem[] {
    if (!this.view.dom.contains(target)) return []
    const chapter = target.closest<HTMLElement>('.chapter')
    if (chapter) return this.chapterMenu(target, chapter)
    if (target.closest(CHAPTER_NOTES)) {
      return [{ label: t('editChapter'), run: () => openChapterAt(target) }]
    }
    const note = target.closest<HTMLElement>('[data-type^="footnote"]')?.dataset.label
    if (note !== undefined) return this.noteMenu(note)
    const items = this.elementMenu(target)
    const link = target.closest('a')
    if (link) items.unshift({ label: t('linkOpen'), run: () => openLink(link, this.host.getPath()) })
    if (canAddNote(this.view.state)) items.push({ label: t('noteAdd'), run: () => this.addNote() })
    return items
  }

  private elementMenu(target: Element): MenuItem[] {
    const element = target.closest<HTMLElement>('h1, h2, h3, h4, h5, h6, img')
    if (!element) return []
    return element.tagName === 'IMG' ? this.imageMenu(element) : this.headingMenu(element)
  }

  /** Ask for a note about the selected text, or for the place of the cursor. */
  addNote() {
    if (!canAddNote(this.view.state)) return
    this.host.ask({
      title: t('note'),
      value: '',
      isLong: true,
      onSubmit: (text) => text && this.view.dispatch(addNote(this.view.state, text)),
    })
  }

  private noteMenu(label: string): MenuItem[] {
    const edit = () =>
      this.host.ask({
        title: t('note'),
        value: noteText(this.view.state.doc, label),
        isLong: true,
        onSubmit: (text) => this.view.dispatch(changeNote(this.view.state, label, text)),
      })
    return [
      { label: t('noteEdit'), run: edit },
      { label: t('noteRemove'), run: () => this.view.dispatch(removeNote(this.view.state, label)) },
    ]
  }

  private chapterMenu(target: Element, chapter: HTMLElement): MenuItem[] {
    const remove = () => {
      if (!chapter.isConnected) return
      const at = this.view.posAtDOM(chapter, 0)
      const node = this.view.state.doc.nodeAt(at)
      if (node?.type.name === 'include') this.view.dispatch(this.view.state.tr.delete(at, at + node.nodeSize))
    }
    return [
      { label: t('editChapter'), run: () => openChapterAt(target) },
      { label: t('removeChapter'), run: remove },
    ]
  }

  private headingMenu(element: HTMLElement): MenuItem[] {
    const toggle = (name: 'omitted' | 'unnumbered') => () => {
      if (!element.isConnected) return
      const $inside = this.view.state.doc.resolve(this.view.posAtDOM(element, 0))
      if ($inside.parent.type.name !== 'heading') return
      const { attrs } = $inside.parent
      const tr = this.view.state.tr.setNodeMarkup($inside.before(), undefined, { ...attrs, [name]: !attrs[name] })
      this.view.dispatch(tr)
    }
    const omitted = element.hasAttribute('data-omitted')
    const items = [{ label: t(omitted ? 'tocInclude' : 'tocExclude'), run: toggle('omitted') }]
    if (readSettings(this.header.text).numbering) {
      const unnumbered = element.hasAttribute('data-unnumbered')
      items.push({ label: t(unnumbered ? 'numberAdd' : 'numberRemove'), run: toggle('unnumbered') })
    }
    return items
  }

  private imageMenu(element: HTMLElement): MenuItem[] {
    const image = () => {
      const at = element.isConnected ? this.view.posAtDOM(element, 0) : -1
      const node = at < 0 ? null : this.view.state.doc.nodeAt(at)
      return node?.type.name === 'image' ? { at, node } : null
    }
    const change = (attrs: { alt: string } | { width: null }) => {
      const found = image()
      if (found) setImage(this.view, found.at, attrs)
    }
    const editLabel = () =>
      this.host.ask({
        title: t('imageLabel'),
        value: element.dataset.label ?? '',
        onSubmit: (alt) => change({ alt }),
      })
    const items = [{ label: t('imageLabelEdit'), run: editLabel }]
    if (image()?.node.attrs.width) {
      items.push({ label: t('imageOriginalSize'), run: () => change({ width: null }) })
    }
    return items
  }

  getPosition = () => getPosition(this.view, this.page)
  restorePosition(position: Position) {
    this.stopSettling = restorePosition(this.view, this.page, position)
  }

  destroy() {
    this.stopSettling()
    this.live.destroy()
    this.justifier.destroy()
    void this.editor.destroy()
  }

  private run(command: Command) {
    command(this.view.state, this.view.dispatch, this.view)
    this.focus()
  }

  private format(): FormatState {
    const { state } = this.view
    const format = getGfmFormat(this.editor.ctx, state)
    const inTable = isInTable(state)
    return {
      strong: format.strong,
      emphasis: format.emphasis,
      underline: hasMark(state, underlineSchema.type(this.editor.ctx)),
      strikethrough: format.strikethrough,
      inlineCode: format.inlineCode,
      blockquote: format.blockquote,
      codeBlock: format.block === 'code_block',
      headingLevel: format.headingLevel,
      list: format.list,
      link: format.link && {
        href: format.link.href,
        text: state.doc.textBetween(format.link.from, format.link.to),
      },
      inTable,
      inTableHeader: inTable && selectedRect(state).top === 0,
      alignment: inTable ? this.alignment() : null,
      tableFits: inTable && selectedRect(state).table.attrs.fit,
    }
  }

  apply(action: FormatAction) {
    const commands = this.editor.ctx.get(commandsCtx)
    const actions: Record<FormatAction, () => unknown> = {
      strong: () => commands.call(toggleStrongCommand.key),
      emphasis: () => commands.call(toggleEmphasisCommand.key),
      underline: () => this.run(toggleUnderline(this.editor.ctx)),
      strikethrough: () => commands.call(toggleStrikethroughCommand.key),
      inlineCode: () => commands.call(toggleInlineCodeCommand.key),
      blockquote: () => commands.call(toggleBlockquoteCommand.key),
      codeBlock: () =>
        commands.call(this.format().codeBlock ? turnIntoTextCommand.key : createCodeBlockCommand.key),
      bullet: () => commands.call(toggleBulletListCommand.key),
      ordered: () => commands.call(toggleOrderedListCommand.key),
      task: () => commands.call(toggleTaskListCommand.key),
      divider: () => commands.call(insertHrCommand.key),
      table: () => commands.call(insertTableCommand.key, { row: 3, col: 3 }),
      addRow: () => commands.call(addRowAfterCommand.key),
      addColumn: () => commands.call(addColAfterCommand.key),
      deleteRow: () => this.deleteRow(),
      deleteColumn: () => this.deleteColumn(),
      deleteTable: () => this.run(deleteTable),
    }
    actions[action]()
    this.focus()
  }

  /** A Markdown table needs its header and at least one more row. */
  private deleteRow() {
    const rect = selectedRect(this.view.state)
    if (rect.top === 0) return
    this.run(rect.map.height - (rect.bottom - rect.top) < 2 ? deleteTable : deleteRow)
  }

  private deleteColumn() {
    const rect = selectedRect(this.view.state)
    this.run(rect.right - rect.left >= rect.map.width ? deleteTable : deleteColumn)
  }

  private alignment(): Alignment | null {
    const { left, right, map, table } = selectedRect(this.view.state)
    // Without an alignment of its own, a column looks like one on the left.
    const found = new Set<Alignment>(
      map.map.slice(left, right).map((cell) => table.nodeAt(cell)?.attrs.alignment ?? 'left'),
    )
    return found.size === 1 ? [...found][0]! : null
  }

  /** Markdown aligns whole columns, not single cells. */
  setAlignment(alignment: Alignment) {
    if (isInTable(this.view.state) && this.alignment() !== alignment) {
      const { left, right, map, tableStart } = selectedRect(this.view.state)
      const { tr } = this.view.state
      const columns = { left, right, top: 0, bottom: map.height }
      for (const cell of map.cellsInRect(columns)) {
        tr.setNodeAttribute(tableStart + cell, 'alignment', alignment)
      }
      this.view.dispatch(tr)
    }
    this.focus()
  }

  /** Make a wide table wrap its text to fit the page, or scroll sideways. */
  setTableFits(fits: boolean) {
    const { state } = this.view
    if (isInTable(state)) {
      this.view.dispatch(state.tr.setNodeAttribute(selectedRect(state).tableStart - 1, 'fit', fits))
    }
    this.focus()
  }

  /** 0 means normal text. */
  setHeading(level: number) {
    const commands = this.editor.ctx.get(commandsCtx)
    if (level) commands.call(wrapInHeadingCommand.key, level)
    else commands.call(turnIntoTextCommand.key)
    this.focus()
  }

  selectedText() {
    const { from, to } = this.view.state.selection
    return this.view.state.doc.textBetween(from, to, ' ')
  }

  /** Returns false if the address is not acceptable. */
  setLink(href: string, text: string): boolean {
    const done = this.editor.ctx.get(commandsCtx).call(setLinkCommand.key, { href, text })
    if (done) this.focus()
    return done
  }

  removeLink() {
    this.editor.ctx.get(commandsCtx).call(removeLinkCommand.key)
    this.focus()
  }

  insertImage({ url, name }: PickedFile) {
    this.editor.ctx.get(commandsCtx).call(insertImageCommand.key, { src: url, alt: name })
    this.focus()
  }

  /** In the text, or in paragraphs of their own if dropped between two. */
  insertImages(files: PickedFile[], at: number) {
    const { state } = this.view
    const { doc, schema, tr } = state
    const images = files.map(({ url, name }) => schema.nodes.image!.create({ src: url, alt: name }))
    // The document may have been saved, or changed, since then.
    const place = Math.min(at, doc.content.size)
    const $place = doc.resolve(place)
    if ($place.parent.canReplaceWith($place.index(), $place.index(), schema.nodes.image!)) tr.insert(place, images)
    else {
      const blocks = Fragment.from(images.map((image) => schema.nodes.paragraph!.create(null, image)))
      tr.insert(dropPoint(doc, place, new Slice(blocks, 0, 0)) ?? doc.content.size, blocks)
    }
    this.view.dispatch(tr)
    this.focus()
  }

  insertToc = () => this.insertBlocks([tocSchema.type(this.editor.ctx).create()])
  insertIncludes = (files: PickedFile[]) =>
    this.insertBlocks(
      files.map(({ url, name }) => includeSchema.type(this.editor.ctx).create({ url, label: name })),
    )

  /** Insert at top level: after the current block, or in place of an empty paragraph. */
  private insertBlocks(nodes: Node[]) {
    const { state } = this.view
    const { $to } = state.selection
    const block = $to.depth ? $to.node(1) : null
    const end = $to.depth ? $to.after(1) : $to.pos
    const replaces = block?.type.name === 'paragraph' && block.content.size === 0
    const start = replaces ? $to.before(1) : end
    const tr = state.tr.replaceWith(start, end, nodes)
    const after = start + nodes.reduce((size, node) => size + node.nodeSize, 0)
    if (!tr.doc.resolve(after).nodeAfter?.isTextblock) tr.insert(after, state.schema.nodes.paragraph!.create())
    this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView())
    this.focus()
  }
}
