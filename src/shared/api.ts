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
export type AppCommand = 'save' | 'saveAs' | 'export' | 'undo' | 'redo' | 'toggleSource' | 'togglePanel' | 'toggleImports' | 'settings' | 'note' | 'saveBeforeClosing'

export interface TabInfo {
  id: number
  name: string
  path: string | null
  dirty: boolean
}

export interface TabsState {
  tabs: TabInfo[]
  /** Id of the tab on screen. */
  active: number
}

/** A number is the position of a tab to go to, from 1. */
export type TabAction =
  | 'new'
  | 'newWindow'
  | 'close'
  | 'closeWindow'
  | 'reopen'
  | 'next'
  | 'previous'
  | 'moveLeft'
  | 'moveRight'
  | 'last'
  | number

/** Functions whose first argument is `tab` are about the document in that tab. */
export interface MomarkApi {
  locale: Locale
  /** 1 and -1 make everything larger or smaller, 0 is the normal size. */
  zoom(step: -1 | 0 | 1): void
  /** The language of the next start. */
  savedLanguage(): Promise<Locale>
  saveLanguage(locale: Locale): Promise<boolean>
  getTabs(): Promise<TabsState>
  onTabs(listener: (state: TabsState) => void): () => void
  selectTab(tab: number): void
  closeTab(tab: number): void
  moveTab(tab: number, index: number): void
  runTabAction(action: TabAction): void
  getDocument(tab: number): Promise<OpenedDocument>
  /** Returns the document again if another program changed it, else null. */
  reloadIfChanged(tab: number): Promise<OpenedDocument | null>
  setDirty(tab: number, dirty: boolean): void
  openDocument(): void
  /** `saveFirst` explains why saving is needed before asking for a name. */
  save(tab: number, text: string, mode: SaveMode): Promise<SaveResult>
  exportSingleFile(tab: number, text: string): Promise<void>
  /** The answer to the `saveBeforeClosing` command. */
  answerSaved(tab: number, saved: boolean): void
  readChapter(path: string): Promise<string | null>
  pickChapters(tab: number): Promise<PickedFile[]>
  pickImage(tab: number): Promise<PickedFile | null>
  savePastedImage(tab: number, data: Uint8Array, mime: string): Promise<PickedFile | null>
  /** Documents open in a tab next to the current one. */
  openLink(url: string, fromFile: string | null): void
  /** The right mouse button was pressed: answer with `showContextMenu`. */
  onContextMenu(listener: () => void): () => void
  /** Show the usual menu, with these extra items first. */
  showContextMenu(labels: string[]): void
  /** One of the extra items was chosen. */
  onContextMenuChoice(listener: (index: number) => void): () => void
  onCommand(listener: (tab: number, command: AppCommand) => void): () => void
  onFileSaved(listener: () => void): () => void
}

/** Custom scheme the page loads local images through. */
export const ASSET_SCHEME = 'momark-asset'
