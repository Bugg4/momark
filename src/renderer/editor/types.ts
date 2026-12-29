import type { TocEntry, TocOptions } from '../../core/toc'
import type { PickedFile } from '../../shared/api'

/** What the toolbar shows as active at the cursor. */
export interface FormatState {
  strong: boolean
  emphasis: boolean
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
}

export type Alignment = 'left' | 'center' | 'right'

export type FormatAction =
  | 'strong'
  | 'emphasis'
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

/** Something offered when clicking with the right mouse button. */
export interface MenuItem {
  label: string
  run(): void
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
  /** The table of contents options changed. */
  refreshOutline(): void
  /** Scroll to a line of the table of contents. */
  reveal(index: number): void
  menuForEntry(index: number): MenuItem[]
  menuFor(target: Element): MenuItem[]
  destroy(): void
}

/** What the editors need from the app around them. */
export interface EditorHost {
  getPath(): string | null
  onChange(): void
  onFormat(format: FormatState): void
  onPasteImage(file: File): void
  getTocOptions(): TocOptions
  onOutline(entries: OutlineEntry[]): void
  onEditImageLabel(label: string, apply: (label: string) => void): void
}
