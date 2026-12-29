import type { TocOptions } from '../core/toc'
import type { Locale } from './i18n'

export interface OpenedDocument {
  /** null for a document that was never saved. */
  path: string | null
  text: string
}

export type SaveResult = { saved: true; path: string; text: string } | { saved: false }

export interface PickedFile {
  /** URL to write in the document, relative to it when possible. */
  url: string
  name: string
}

export type SaveMode = 'save' | 'saveAs' | 'saveFirst'

/** Things the native menu (or the main process) asks the page to do. */
export type AppCommand = 'save' | 'saveAs' | 'export' | 'undo' | 'redo' | 'toggleSource' | 'togglePanel' | 'saveAndClose'

export interface MomarkApi {
  locale: Locale
  getDocument(): Promise<OpenedDocument>
  /** Returns the document again if another program changed it, else null. */
  reloadIfChanged(): Promise<OpenedDocument | null>
  setDirty(dirty: boolean): void
  newDocument(): void
  openDocument(): void
  /** `saveFirst` explains why saving is needed before asking for a name. */
  save(text: string, mode: SaveMode): Promise<SaveResult>
  exportSingleFile(text: string, toc: TocOptions): Promise<void>
  closeWindow(): void
  readChapter(path: string): Promise<string | null>
  pickChapters(): Promise<PickedFile[]>
  pickImage(): Promise<PickedFile | null>
  savePastedImage(data: Uint8Array, mime: string): Promise<PickedFile | null>
  openLink(url: string, fromFile: string | null): void
  /** The right mouse button was pressed: answer with `showContextMenu`. */
  onContextMenu(listener: () => void): () => void
  /** Show the usual menu, with these extra items first. */
  showContextMenu(labels: string[]): void
  /** One of the extra items was chosen. */
  onContextMenuChoice(listener: (index: number) => void): () => void
  onCommand(listener: (command: AppCommand) => void): () => void
  onFileSaved(listener: () => void): () => void
}

/** Custom scheme the page loads local images through. */
export const ASSET_SCHEME = 'momark-asset'
