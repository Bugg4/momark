import type { ImportNode } from '../../core/imports'
import type { Place } from '../../core/places'
import type { DocumentSettings } from '../../core/settings'
import type { TocEntry } from '../../core/toc'
import type { PickedFile } from '../../shared/api'

/** What the toolbar shows as active at the cursor. */
export interface FormatState {
  strong: boolean
  emphasis: boolean
  underline: boolean
  strikethrough: boolean
  inlineCode: boolean
  blockquote: boolean
  codeBlock: boolean
  headingLevel: number | null
  list: 'bullet' | 'ordered' | 'task' | null
  link: { href: string; text: string } | null
  inTable: boolean
  inTableHeader: boolean
  /** Of the selected columns; null outside tables, or if they differ. */
  alignment: Alignment | null
  /** The table wraps its text to fit the page, instead of scrolling. */
  tableFits: boolean
}

export type Alignment = 'left' | 'center' | 'right'

export type FormatAction =
  | 'strong'
  | 'emphasis'
  | 'underline'
  | 'strikethrough'
  | 'inlineCode'
  | 'blockquote'
  | 'codeBlock'
  | 'bullet'
  | 'ordered'
  | 'task'
  | 'divider'
  | 'table'
  | 'addRow'
  | 'addColumn'
  | 'deleteRow'
  | 'deleteColumn'
  | 'deleteTable'

/** A line of the table of contents. */
export type OutlineEntry = Omit<TocEntry, 'item'>

export interface Outline {
  entries: OutlineEntry[]
  imports: ImportNode[]
  settings: DocumentSettings
  /** Levels of all headings, also those that are not listed. */
  levels: number[]
}

/** Something offered when clicking with the right mouse button. */
export interface MenuItem {
  label: string
  run(): void
}

/** Where the user is, to go there in the other view. */
export interface Position {
  cursor: Place
  /** What to keep at the same height: the cursor, or the first line if it is out of view. */
  anchor: Place
  /** Of the anchor, from the top of the page, in pixels. */
  top: number
}

/** What both the formatted and the source editor can do. */
export interface DocumentEditor {
  getText(): string
  /** Cheap check, called on every keystroke. */
  isChanged(): boolean
  /** The current content is now what is on disk. */
  markSaved(): void
  focus(): void
  /** Its tab is on screen again. */
  resume(): void
  undo(): void
  redo(): void
  insertToc(): void
  insertIncludes(files: PickedFile[]): void
  insertImage(file: PickedFile): void
  /** Read the imported chapters again if they changed. */
  refreshChapters(): Promise<void>
  /** Kept in the document itself, as front matter. */
  getPosition(): Position
  restorePosition(position: Position): void
  setSettings(settings: DocumentSettings): void
  /** Scroll to a line of the table of contents. */
  reveal(index: number): void
  menuForEntry(index: number): MenuItem[]
  menuFor(target: Element): MenuItem[]
  destroy(): void
}

export interface TextQuestion {
  title: string
  value: string
  /** More than a few words. */
  isLong?: boolean
  onSubmit(value: string): void
}

/** What the editors need from the app around them. */
export interface EditorHost {
  getPath(): string | null
  onChange(): void
  onFormat(format: FormatState): void
  onPasteImage(file: File): void
  onOutline(outline: Outline): void
  /** A heading was clicked; `index` is its entry in the outline. */
  onHeadingClick(index: number): void
  /** Ask the user for some text. */
  ask(question: TextQuestion): void
}
