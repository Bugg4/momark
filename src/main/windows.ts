import { join } from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import { baseName, pathKey } from '../core/paths'
import type { AppCommand, Position, TabAction, TabsState } from '../shared/api'
import { DEFAULT_FORMAT, type FileFormat, loadFile } from './files'
import { currentLocale, t } from './locale'
import { addRecent, forgetRecent, savedWindows, saveWindows } from './session'

interface LoadedFile {
  path: string | null
  text: string
  format: FileFormat
  mtime: number
  /** Text that has no file yet, kept in case the program stops. */
  draft?: string
  /** Where the user was. */
  position?: Position
}

/** One tab shows one document. */
export interface DocumentTab extends LoadedFile {
  id: number
  window: BrowserWindow
  dirty: boolean
  /** The tab this one was opened from, to go back to. */
  opener: number | null
  /** A save in progress. */
  saving?: Promise<unknown>
  /** Tells whether the page managed to save, when asked to before closing. */
  onSaved?: (saved: boolean) => void
}

/** This process owns the list of tabs; the page only shows it. */
export interface AppWindow {
  window: BrowserWindow
  tabs: DocumentTab[]
  active: number
  /** A question about unsaved changes is on screen. */
  asking: boolean
  /** Everything was asked: just close. */
  closing: boolean
  /** What was last clicked with the right mouse button. */
  menuParams?: Electron.ContextMenuParams
}

const BLANK: LoadedFile = { path: null, text: '', format: DEFAULT_FORMAT, mtime: 0 }
const REMEMBERED = 25

const windows = new Map<number, AppWindow>()
/** Documents whose tab was closed, the last one at the end. */
const closed: { path: string; index: number }[] = []
let lastFocused: AppWindow | undefined
let nextId = 1

export const windowOf = (webContentsId: number) => windows.get(webContentsId)
export const allWindows = () => [...windows.values()]
export const allDocuments = () => allWindows().flatMap(({ tabs }) => tabs)

const activeTab = (win: AppWindow) => win.tabs.find(({ id }) => id === win.active)!
const nameOf = (tab: DocumentTab) => (tab.path ? baseName(tab.path) : t('untitled'))
const isBlank = (tab: DocumentTab) => !tab.path && !tab.dirty

export function sendCommand(win: AppWindow, command: AppCommand, tab = activeTab(win)) {
  win.window.webContents.send('command', tab.id, command)
}

export const tabsState = ({ tabs, active }: AppWindow): TabsState => ({
  active,
  tabs: tabs.map((tab) => ({ id: tab.id, name: nameOf(tab), path: tab.path, dirty: tab.dirty })),
})

/** Keep note of what is open, to open it again at the next start. */
export function rememberTabs() {
  const saved = allWindows().map((win) => {
    const tabs = win.tabs.filter(({ path, draft }) => path || draft)
    return {
      active: Math.max(0, tabs.findIndex(({ id }) => id === win.active)),
      tabs: tabs.map(({ path, draft, position }) => ({ path, draft, position })),
    }
  })
  saveWindows(saved.filter(({ tabs }) => tabs.length))
}

/** Show changes to the tabs, in the page and in the title of the window. */
export function publish(win: AppWindow) {
  rememberTabs()
  const tab = activeTab(win)
  win.window.setTitle(`${tab.dirty ? '• ' : ''}${nameOf(tab)} – MoMark`)
  win.window.webContents.send('tabs', tabsState(win))
}

export function publishTab(tab: DocumentTab) {
  const win = windowOf(tab.window.webContents.id)
  if (win) publish(win)
}

const newTab = (window: BrowserWindow, file: LoadedFile, opener: number | null = null): DocumentTab => ({
  ...file,
  id: nextId++,
  window,
  dirty: file.draft !== undefined,
  opener,
})

function insertTab(win: AppWindow, index: number, file: LoadedFile, opener: number | null = null) {
  const tab = newTab(win.window, file, opener)
  win.tabs.splice(index, 0, tab)
  win.active = tab.id
  publish(win)
}

export function selectTab(win: AppWindow, id: number) {
  if (!win.tabs.some((tab) => tab.id === id)) return
  win.active = id
  publish(win)
}

export function moveTab(win: AppWindow, id: number, index: number) {
  const from = win.tabs.findIndex((tab) => tab.id === id)
  if (from < 0 || index < 0 || index >= win.tabs.length) return
  win.tabs.splice(index, 0, ...win.tabs.splice(from, 1))
  publish(win)
}

/** Close a tab, asking first about unsaved changes. */
export async function closeTab(win: AppWindow, id: number) {
  const tab = win.tabs.find((other) => other.id === id)
  if (!tab || win.asking || !(await mayClose(win, [tab]))) return

  const index = win.tabs.indexOf(tab)
  if (index < 0) return
  if (win.tabs.length === 1) {
    win.closing = true
    win.window.close()
    return
  }
  win.tabs.splice(index, 1)
  if (tab.path) {
    closed.push({ path: tab.path, index })
    if (closed.length > REMEMBERED) closed.shift()
  }
  if (win.active === id) {
    const next = win.tabs.find((other) => other.id === tab.opener) ?? win.tabs[index] ?? win.tabs[index - 1]!
    win.active = next.id
  }
  publish(win)
}

/** Ask about each unsaved document. False if one of them must stay open. */
async function mayClose(win: AppWindow, tabs: DocumentTab[]): Promise<boolean> {
  win.asking = true
  try {
    for (const tab of tabs) {
      await tab.saving
      if (!tab.dirty) continue
      selectTab(win, tab.id)
      const { response } = await dialog.showMessageBox(win.window, {
        type: 'question',
        message: t('unsavedTitle', { name: nameOf(tab) }),
        detail: t('unsavedDetail'),
        buttons: [t('save'), t('dontSave'), t('cancel')],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      })
      if (response === 2) return false
      if (response === 1) {
        tab.draft = undefined
        rememberTabs()
      }
      if (response === 0) {
        const saved = new Promise<boolean>((resolve) => (tab.onSaved = resolve))
        sendCommand(win, 'saveBeforeClosing', tab)
        if (!(await saved)) return false
      }
    }
    return true
  } finally {
    win.asking = false
  }
}

/** Go back to the last closed document that still exists. */
async function reopenTab(win: AppWindow) {
  const last = closed.pop()
  if (last) await openPath(last.path, { from: win, index: last.index })
}

const ZOOM_STEP = 0.5
const MAX_ZOOM = 5

/** Make everything larger or smaller; 0 goes back to the normal size. */
export function zoom({ webContents }: BrowserWindow, step: number) {
  const level = step ? webContents.getZoomLevel() + Math.sign(step) * ZOOM_STEP : 0
  webContents.setZoomLevel(Math.max(-MAX_ZOOM, Math.min(MAX_ZOOM, level)))
}

/** What the keyboard, the menu and the tab strip can do. */
export function runTabAction(win: AppWindow, action: TabAction) {
  const { tabs, active } = win
  const index = tabs.findIndex((tab) => tab.id === active)
  const step = (by: number) => selectTab(win, tabs[(index + by + tabs.length) % tabs.length]!.id)
  switch (action) {
    case 'new':
      return insertTab(win, tabs.length, BLANK)
    case 'newWindow':
      return void createWindow()
    case 'close':
      return void closeTab(win, active)
    case 'closeWindow':
      return win.window.close()
    case 'reopen':
      return void reopenTab(win)
    case 'next':
      return step(1)
    case 'previous':
      return step(-1)
    case 'moveRight':
      return moveTab(win, active, index + 1)
    case 'moveLeft':
      return moveTab(win, active, index - 1)
    case 'last':
      return selectTab(win, tabs.at(-1)!.id)
    default: {
      const tab = tabs[action - 1]
      if (tab) selectTab(win, tab.id)
    }
  }
}

interface OpenOptions {
  /** Where to open it; the window used last if omitted. */
  from?: AppWindow
  index?: number
  /** Put it next to the current tab, and return there when it is closed. */
  beside?: boolean
}

/** Show a file: in its tab if it is open, else in place of a blank tab or in a new one. */
export async function openPath(path: string, { from, index, beside }: OpenOptions = {}) {
  const showExisting = () => {
    for (const win of allWindows()) {
      const tab = win.tabs.find((other) => other.path && pathKey(other.path) === pathKey(path))
      if (!tab) continue
      selectTab(win, tab.id)
      bringToFront(win)
      return true
    }
    return false
  }
  if (showExisting()) return
  let file: LoadedFile
  try {
    file = { path, ...(await loadFile(path)) }
  } catch (error) {
    forgetRecent(path)
    dialog.showErrorBox(t('openFailed'), `${path}\n\n${(error as Error).message}`)
    return
  }
  // Another click may have opened it in the meantime.
  if (showExisting()) return
  addRecent(path)

  const win = [from, lastFocused, allWindows()[0]].find((w) => w && !w.window.isDestroyed())
  if (!win) return void createWindow([file])
  const current = activeTab(win)
  const at = win.tabs.indexOf(current)
  if (isBlank(current)) {
    win.tabs.splice(at, 1)
    insertTab(win, at, file)
  } else {
    insertTab(win, index ?? (beside ? at + 1 : win.tabs.length), file, beside ? current.id : null)
  }
  bringToFront(win)
}

function bringToFront({ window }: AppWindow) {
  if (window.isMinimized()) window.restore()
  if (window.isVisible()) window.focus()
}

/** Open again what was open when the program was closed, except files that are gone. */
export async function restoreWindows() {
  // Opening the first one changes the list.
  for (const { tabs, active } of [...savedWindows()]) {
    const files = await Promise.all(
      tabs.map(async ({ path, draft, position }): Promise<LoadedFile | null> => {
        if (!path) return { ...BLANK, draft, position }
        return loadFile(path).then(
          (file) => ({ path, position, ...file }),
          () => null,
        )
      }),
    )
    const found = files.filter((file) => file !== null)
    const current = files[active]
    if (found.length) createWindow(found, current ? found.indexOf(current) : 0)
  }
}

export function createWindow(files: LoadedFile[] = [BLANK], active = 0) {
  const last = BrowserWindow.getFocusedWindow()?.getPosition()
  const window = new BrowserWindow({
    // Of the page: the toolbar fits on one line.
    useContentSize: true,
    width: 1240,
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
  const tabs = files.map((file) => newTab(window, file))
  const win: AppWindow = { window, tabs, active: tabs[active]!.id, asking: false, closing: false }
  const id = window.webContents.id
  windows.set(id, win)
  lastFocused = win
  publish(win)

  window.once('ready-to-show', () => window.show())
  window.on('focus', () => (lastFocused = win))
  window.on('page-title-updated', (event) => event.preventDefault())
  window.on('closed', () => {
    windows.delete(id)
    // Those of the last window are opened again next time.
    if (windows.size) rememberTabs()
    if (lastFocused === win) lastFocused = undefined
  })
  window.on('close', (event) => {
    if (win.closing || !win.tabs.some(({ dirty }) => dirty)) return
    event.preventDefault()
    if (!win.asking) void closeWindow(win)
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('context-menu', (_event, params) => {
    // The page knows what was clicked: it answers with the items to add.
    win.menuParams = params
    window.webContents.send('context-menu')
  })

  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void window.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

/** Nothing is closed until every unsaved document has an answer. */
async function closeWindow(win: AppWindow) {
  if (!(await mayClose(win, [...win.tabs]))) return
  win.closing = true
  win.window.close()
}
