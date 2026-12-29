import { join } from 'node:path'
import { BrowserWindow, dialog, Menu, type MenuItemConstructorOptions } from 'electron'
import { baseName, pathKey } from '../core/paths'
import type { AppCommand } from '../shared/api'
import { DEFAULT_FORMAT, type FileFormat, loadFile } from './files'
import { currentLocale, t } from './locale'

/** One window shows one document. */
export interface DocumentWindow {
  window: BrowserWindow
  path: string | null
  text: string
  format: FileFormat
  mtime: number
  dirty: boolean
  closing: boolean
  /** What was last clicked with the right mouse button. */
  menuParams?: Electron.ContextMenuParams
}

const documents = new Map<number, DocumentWindow>()

export const documentOf = (webContentsId: number) => documents.get(webContentsId)
export const allDocuments = () => [...documents.values()]

export const sendCommand = (window: BrowserWindow, command: AppCommand) =>
  window.webContents.send('command', command)

const nameOf = (doc: DocumentWindow) => (doc.path ? baseName(doc.path) : t('untitled'))

export function updateTitle(doc: DocumentWindow) {
  doc.window.setTitle(`${doc.dirty ? '• ' : ''}${nameOf(doc)} – MoMark`)
}

/** Open a file: focus it if already open, reuse a blank window, else make a new one. */
export async function openPath(path: string, from?: BrowserWindow) {
  const existing = allDocuments().find((doc) => doc.path && pathKey(doc.path) === pathKey(path))
  if (existing) {
    if (existing.window.isMinimized()) existing.window.restore()
    existing.window.focus()
    return
  }
  try {
    const loaded = await loadFile(path)
    const blank = allDocuments().find((doc) => doc.window === from && !doc.path && !doc.dirty)
    if (blank) {
      Object.assign(blank, { path, ...loaded })
      updateTitle(blank)
      blank.window.webContents.reload()
    } else {
      createWindow({ path, ...loaded })
    }
  } catch (error) {
    dialog.showErrorBox(t('openFailed'), `${path}\n\n${(error as Error).message}`)
  }
}

export function createWindow(
  file: Pick<DocumentWindow, 'path' | 'text' | 'format' | 'mtime'> = {
    path: null,
    text: '',
    format: DEFAULT_FORMAT,
    mtime: 0,
  },
) {
  const last = BrowserWindow.getFocusedWindow()?.getPosition()
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 520,
    minHeight: 400,
    ...(last && { x: last[0]! + 32, y: last[1]! + 32 }),
    show: false,
    backgroundColor: '#f6f5f2',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      additionalArguments: [`--momark-locale=${currentLocale()}`],
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  const doc: DocumentWindow = { window, ...file, dirty: false, closing: false }
  const id = window.webContents.id
  documents.set(id, doc)
  updateTitle(doc)

  window.once('ready-to-show', () => window.show())
  window.on('page-title-updated', (event) => event.preventDefault())
  window.on('closed', () => documents.delete(id))
  window.on('close', (event) => {
    if (!doc.dirty || doc.closing) return
    event.preventDefault()
    void confirmClose(doc)
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('context-menu', (_event, params) => {
    // The page knows what was clicked: it answers with the items to add.
    doc.menuParams = params
    window.webContents.send('context-menu')
  })

  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void window.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

async function confirmClose(doc: DocumentWindow) {
  const { response } = await dialog.showMessageBox(doc.window, {
    type: 'question',
    message: t('unsavedTitle', { name: nameOf(doc) }),
    detail: t('unsavedDetail'),
    buttons: [t('save'), t('dontSave'), t('cancel')],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  })
  if (response === 0) sendCommand(doc.window, 'saveAndClose')
  if (response === 1) closeNow(doc)
}

export function closeNow(doc: DocumentWindow) {
  doc.closing = true
  doc.window.close()
}

/** Electron has no right-click menu of its own: add clipboard and spelling. */
export function showContextMenu(doc: DocumentWindow, labels: string[]) {
  const { window, menuParams } = doc
  if (!menuParams) return
  const { editFlags, misspelledWord, dictionarySuggestions, isEditable, selectionText } = menuParams
  const groups: MenuItemConstructorOptions[][] = [
    labels.map((label, index) => ({
      label,
      click: () => window.webContents.send('context-menu:choice', index),
    })),
  ]
  if (isEditable && misspelledWord) {
    groups.push([
      ...dictionarySuggestions.slice(0, 5).map((word) => ({
        label: word,
        click: () => window.webContents.replaceMisspelling(word),
      })),
      {
        label: t('addToDictionary'),
        click: () => void window.webContents.session.addWordToSpellCheckerDictionary(misspelledWord),
      },
    ])
  }
  if (isEditable) {
    groups.push(
      [
        { role: 'cut', label: t('cut'), enabled: editFlags.canCut },
        { role: 'copy', label: t('copy'), enabled: editFlags.canCopy },
        { role: 'paste', label: t('paste'), enabled: editFlags.canPaste },
        { role: 'pasteAndMatchStyle', label: t('pastePlain'), enabled: editFlags.canPaste },
      ],
      [{ role: 'selectAll', label: t('selectAll') }],
    )
  } else if (selectionText) {
    groups.push([{ role: 'copy', label: t('copy') }])
  }
  const items = groups
    .filter((group) => group.length)
    .flatMap((group, i) => (i ? [{ type: 'separator' as const }, ...group] : group))
  if (items.length) Menu.buildFromTemplate(items).popup({ window })
}
