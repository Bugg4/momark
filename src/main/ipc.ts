import { constants, existsSync } from 'node:fs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { dialog, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, shell } from 'electron'
import { exportSingleFile } from '../core/export'
import { baseName, encodeUrl, isExternal, pathKey, relativeFrom, resolveFrom, stem } from '../core/paths'
import { isLocale } from '../shared/i18n'
import { rebaseMarkdown } from '../core/rebase'
import type { OpenedDocument, PickedFile, Position, RecentDocument, SaveMode, SaveResult } from '../shared/api'
import { IMAGE_EXTENSIONS } from './assets'
import { DEFAULT_FORMAT, loadFile, modifiedAt, saveFile } from './files'
import { savedLocale, t } from './locale'
import { MARKDOWN_EXTENSIONS, openWithDialog, saveLanguage } from './menu'
import { showContextMenu } from './context-menu'
import { addRecent, recentPaths } from './session'
import { closeTerminal, resizeTerminal, startTerminal, writeTerminal } from './terminal'
import {
  allDocuments,
  allWindows,
  type AppWindow,
  closeTab,
  type DocumentTab,
  moveTab,
  openPath,
  publishTab,
  rememberTabs,
  runTabAction,
  selectTab,
  tabsState,
  windowOf,
  zoom,
} from './windows'

const isMarkdown = (path: string) => MARKDOWN_EXTENSIONS.includes(extname(path).slice(1).toLowerCase())

const readChapter = async (path: string): Promise<string | null> => {
  if (!isMarkdown(path)) return null
  return loadFile(path).then(
    (file) => file.text,
    () => null,
  )
}

type IpcEvent = IpcMainEvent | IpcMainInvokeEvent

/** Handlers about a window. */
const inWindow =
  (handler: (win: AppWindow, ...args: never[]) => unknown) =>
  (event: IpcEvent, ...args: unknown[]) => {
    const win = windowOf(event.sender.id)
    return win && handler(win, ...(args as never[]))
  }

/** Handlers about the document in a tab. */
const inTab = (handler: (doc: DocumentTab, ...args: never[]) => unknown) =>
  inWindow((win, id: number, ...args) => {
    const doc = win.tabs.find((tab) => tab.id === id)
    return doc && handler(doc, ...args)
  })

export function registerIpc() {
  ipcMain.handle('tabs:get', inWindow(tabsState))
  ipcMain.on('tabs:select', inWindow(selectTab))
  ipcMain.on('tabs:close', inWindow(closeTab))
  ipcMain.on('tabs:move', inWindow(moveTab))
  ipcMain.on('tabs:action', inWindow(runTabAction))

  ipcMain.on(
    'zoom',
    inWindow(({ window }, step: number) => zoom(window, step)),
  )
  ipcMain.handle('language:get', savedLocale)
  ipcMain.handle('language:save', (_event, locale: unknown) => isLocale(locale) && saveLanguage(locale))

  ipcMain.handle('document:get', inTab(getDocument))
  ipcMain.handle('document:reload-if-changed', inTab(reloadIfChanged))
  ipcMain.handle('document:save', inTab(trackSave))
  ipcMain.handle('document:export', inTab(exportDocument))
  ipcMain.handle('chapter:pick', inTab(pickChapters))
  ipcMain.handle('image:pick', inTab(pickImage))
  ipcMain.handle('image:paste', inTab(savePastedImage))
  ipcMain.handle('image:add', inTab(addImage))
  ipcMain.handle('terminal:start', inWindow(startTerminal))
  ipcMain.on('terminal:write', inWindow(writeTerminal))
  ipcMain.on('terminal:resize', inWindow(resizeTerminal))
  ipcMain.on('terminal:close', inWindow(closeTerminal))
  ipcMain.on('document:dirty', inTab(setDirty))
  ipcMain.on(
    'document:draft',
    inTab((doc, draft: string) => {
      if (doc.path || !doc.dirty) return
      doc.draft = draft
      rememberTabs()
    }),
  )
  ipcMain.on(
    'document:position',
    inTab((doc, position: Position) => {
      doc.position = position
      rememberTabs()
    }),
  )
  ipcMain.on(
    'document:saved-before-closing',
    inTab((doc, saved: boolean) => doc.onSaved?.(saved)),
  )

  ipcMain.handle(
    'chapter:read',
    inWindow((_win, path: string) => readChapter(path)),
  )
  ipcMain.on(
    'document:open',
    inWindow((win) => openWithDialog(win)),
  )
  ipcMain.handle('recent:get', getRecent)
  ipcMain.on(
    'recent:open',
    inWindow((win, path: string) => recentPaths().includes(path) && openPath(path, { from: win })),
  )
  ipcMain.on('link:open', inWindow(openLink))
  ipcMain.on('context-menu:show', inWindow(showContextMenu))
}

function getDocument(doc: DocumentTab): OpenedDocument {
  const { path, text, draft, position } = doc
  if (draft === undefined) setDirty(doc, false) // The page starts again from the file.
  return { path, text, draft, position }
}

function getRecent(): RecentDocument[] {
  const open = new Set(allDocuments().map(({ path }) => path && pathKey(path)))
  return recentPaths()
    .filter((path) => !open.has(pathKey(path)) && existsSync(path))
    .map((path) => ({ path, name: baseName(path), folder: dirname(path) }))
}

function setDirty(doc: DocumentTab, dirty: boolean) {
  if (doc.dirty === dirty) return
  doc.dirty = dirty
  if (!dirty) doc.draft = undefined
  publishTab(doc)
}

async function reloadIfChanged(doc: DocumentTab): Promise<OpenedDocument | null> {
  if (!doc.path || doc.dirty) return null
  try {
    if ((await modifiedAt(doc.path)) === doc.mtime) return null
    const before = doc.text
    Object.assign(doc, await loadFile(doc.path))
    return doc.text === before ? null : { path: doc.path, text: doc.text }
  } catch {
    return null // Deleted or unreachable: keep what is on screen.
  }
}

function trackSave(doc: DocumentTab, text: string, mode: SaveMode): Promise<SaveResult> {
  const saving = save(doc, text, mode)
  doc.saving = saving
  return saving
}

async function save(doc: DocumentTab, text: string, mode: SaveMode): Promise<SaveResult> {
  const oldPath = doc.path
  const quiet = mode === 'autosave'
  if (quiet) {
    // Not while the user is deciding whether to save.
    if (!oldPath || windowOf(doc.window.webContents.id)?.asking) return { saved: false, later: true }
    // Changes made by other programs are never replaced without asking.
    const now = await modifiedAt(oldPath).catch(() => null)
    if (now !== doc.mtime) return { saved: false }
  }
  if (mode === 'saveFirst' && !oldPath) {
    const { response } = await dialog.showMessageBox(doc.window, {
      type: 'info',
      message: t('saveFirstTitle'),
      detail: t('saveFirstDetail'),
      buttons: [t('save'), t('cancel')],
      cancelId: 1,
      noLink: true,
    })
    if (response === 1) return { saved: false }
  }

  const path = mode === 'saveAs' || !oldPath ? await askWhereToSave(doc, text) : oldPath
  if (!path) return { saved: false }
  const moved = oldPath !== null && pathKey(oldPath) !== pathKey(path)
  if (!quiet && !moved && oldPath && !(await mayOverwrite(doc))) return { saved: false }

  try {
    const content = moved ? rebaseMarkdown(text, oldPath, path) : text
    const mtime = await saveFile(path, content, doc.format)
    Object.assign(doc, { path, text: content, mtime, dirty: false, draft: undefined })
    if (!quiet) addRecent(path)
    publishTab(doc)
    for (const { window } of allWindows()) window.webContents.send('file-saved')
    return { saved: true, path, text: content }
  } catch (error) {
    if (!quiet) dialog.showErrorBox(t('saveFailed'), `${path}\n\n${(error as Error).message}`)
    return { saved: false }
  }
}

/** Suggest the first heading as file name, as word processors do. */
async function askWhereToSave(doc: DocumentTab, text: string) {
  const heading = /^#{1,6}[ \t]+(.+?)[ \t#]*$/m.exec(text)?.[1]
  const name = heading?.replace(/[\\/:*?"<>|`[\]]/g, '').trim().slice(0, 60)
  const { filePath } = await dialog.showSaveDialog(doc.window, {
    defaultPath: doc.path ?? `${name || t('untitled')}.md`,
    filters: [{ name: t('markdownFiles'), extensions: ['md'] }],
  })
  return filePath || null
}

async function mayOverwrite(doc: DocumentTab) {
  const now = await modifiedAt(doc.path!).catch(() => null)
  if (now === null || now === doc.mtime) return true
  const { response } = await dialog.showMessageBox(doc.window, {
    type: 'warning',
    message: t('changedTitle', { name: baseName(doc.path!) }),
    detail: t('changedDetail'),
    buttons: [t('overwrite'), t('cancel')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  })
  return response === 0
}

async function exportDocument(doc: DocumentTab, text: string) {
  if (!doc.path) return
  const { filePath } = await dialog.showSaveDialog(doc.window, {
    defaultPath: join(dirname(doc.path), `${stem(doc.path)} (${t('exportSuffix')}).md`),
    filters: [{ name: t('markdownFiles'), extensions: ['md'] }],
  })
  if (!filePath) return
  try {
    const { markdown, problems } = await exportSingleFile(text, doc.path, filePath, readChapter, t('toc'))
    // Exporting over an open document or a chapter would destroy the original.
    if (allDocuments().some((other) => other.path && pathKey(other.path) === pathKey(filePath))) {
      throw new Error(baseName(filePath))
    }
    await saveFile(filePath, markdown, DEFAULT_FORMAT)
    if (!problems.length) return
    await dialog.showMessageBox(doc.window, {
      type: 'warning',
      message: t('exportProblems'),
      detail: problems
        .map(({ url, reason }) => t(reason === 'loop' ? 'problemLoop' : 'problemMissing', { url }))
        .join('\n'),
    })
  } catch (error) {
    dialog.showErrorBox(t('saveFailed'), (error as Error).message)
  }
}

const picked = (doc: DocumentTab, path: string): PickedFile => ({
  url: encodeUrl(relativeFrom(doc.path!, path)),
  name: stem(path),
})

async function pickChapters(doc: DocumentTab): Promise<PickedFile[]> {
  if (!doc.path) return []
  const { filePaths } = await dialog.showOpenDialog(doc.window, {
    defaultPath: dirname(doc.path),
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: t('markdownFiles'), extensions: MARKDOWN_EXTENSIONS }],
  })
  return filePaths.map((path) => picked(doc, path))
}

async function pickImage(doc: DocumentTab): Promise<PickedFile | null> {
  if (!doc.path) return null
  const { filePaths } = await dialog.showOpenDialog(doc.window, {
    defaultPath: dirname(doc.path),
    properties: ['openFile'],
    filters: [{ name: t('images'), extensions: IMAGE_EXTENSIONS }],
  })
  return filePaths[0] ? picked(doc, filePaths[0]) : null
}

/** Pasted pictures are stored in an "images" folder next to the document. */
async function savePastedImage(doc: DocumentTab, data: Uint8Array, mime: string) {
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[mime]
  if (!doc.path || !extension) return null
  try {
    const folder = join(dirname(doc.path), 'images')
    await mkdir(folder, { recursive: true })
    let number = 1
    const file = () => join(folder, `${stem(doc.path!)}-${number}.${extension}`)
    while (existsSync(file())) number++
    await writeFile(file(), data, { flag: 'wx' })
    return picked(doc, file())
  } catch (error) {
    dialog.showErrorBox(t('saveFailed'), (error as Error).message)
    return null
  }
}

/**
 * A picture dropped on the document. It is copied to the "images" folder, as it
 * may come from the desktop or a camera, unless it already is with the document.
 */
async function addImage(doc: DocumentTab, source: string): Promise<PickedFile | null> {
  const extension = extname(source)
  if (!doc.path || !IMAGE_EXTENSIONS.includes(extension.slice(1).toLowerCase())) return null
  if (!/^(\.\.\/|\/|\w:)/.test(relativeFrom(doc.path, source))) return picked(doc, source)
  try {
    const folder = join(dirname(doc.path), 'images')
    await mkdir(folder, { recursive: true })
    for (let number = 1; ; number++) {
      const target = join(folder, `${stem(source)}${number > 1 ? `-${number}` : ''}${extension}`)
      try {
        await copyFile(source, target, constants.COPYFILE_EXCL)
        return { ...picked(doc, target), name: stem(source) }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
  } catch (error) {
    dialog.showErrorBox(t('saveFailed'), (error as Error).message)
    return null
  }
}

function openLink(win: AppWindow, url: string, fromFile: string | null) {
  if (/^(https?|mailto):/i.test(url)) return void shell.openExternal(url)
  if (isExternal(url)) return
  const path = resolveFrom(fromFile, url)
  if (!path) return
  // Never launch other files from a link: just show where they are.
  if (isMarkdown(path)) void openPath(path, { from: win, beside: true })
  else shell.showItemInFolder(path)
}
