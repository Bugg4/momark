import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { dialog, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, shell } from 'electron'
import { exportSingleFile } from '../core/export'
import { baseName, encodeUrl, isExternal, pathKey, relativeFrom, resolveFrom, stem } from '../core/paths'
import { rebaseMarkdown } from '../core/rebase'
import type { TocOptions } from '../core/toc'
import type { OpenedDocument, PickedFile, SaveMode, SaveResult } from '../shared/api'
import { IMAGE_EXTENSIONS } from './assets'
import { DEFAULT_FORMAT, loadFile, modifiedAt, saveFile } from './files'
import { t } from './locale'
import { MARKDOWN_EXTENSIONS, openWithDialog } from './menu'
import {
  allDocuments,
  closeNow,
  createWindow,
  type DocumentWindow,
  documentOf,
  openPath,
  showContextMenu,
  updateTitle,
} from './windows'

const isMarkdown = (path: string) => MARKDOWN_EXTENSIONS.includes(extname(path).slice(1).toLowerCase())

const readChapter = async (path: string): Promise<string | null> => {
  if (!isMarkdown(path)) return null
  return loadFile(path).then(
    (file) => file.text,
    () => null,
  )
}

export function registerIpc() {
  type Handler = (doc: DocumentWindow, ...args: never[]) => unknown
  const bind = (handler: Handler) => (event: IpcMainEvent | IpcMainInvokeEvent, ...args: unknown[]) => {
    const doc = documentOf(event.sender.id)
    return doc && handler(doc, ...(args as never[]))
  }
  const handle = (channel: string, handler: Handler) => ipcMain.handle(channel, bind(handler))
  const on = (channel: string, handler: Handler) => ipcMain.on(channel, bind(handler))

  handle('document:get', (doc): OpenedDocument => ({ path: doc.path, text: doc.text }))
  handle('document:reload-if-changed', reloadIfChanged)
  handle('document:save', save)
  handle('document:export', exportDocument)
  handle('chapter:read', (_doc, path: string) => readChapter(path))
  handle('chapter:pick', pickChapters)
  handle('image:pick', pickImage)
  handle('image:paste', savePastedImage)

  on('document:dirty', (doc, dirty: boolean) => {
    doc.dirty = dirty
    updateTitle(doc)
  })
  on('document:new', () => createWindow())
  on('document:open', (doc) => openWithDialog(doc.window))
  on('window:close', closeNow)
  on('link:open', openLink)
  on('context-menu:show', showContextMenu)
}

async function reloadIfChanged(doc: DocumentWindow): Promise<OpenedDocument | null> {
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

async function save(doc: DocumentWindow, text: string, mode: SaveMode): Promise<SaveResult> {
  const oldPath = doc.path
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
  if (!moved && oldPath && !(await mayOverwrite(doc))) return { saved: false }

  try {
    const content = moved ? rebaseMarkdown(text, oldPath, path) : text
    const mtime = await saveFile(path, content, doc.format)
    Object.assign(doc, { path, text: content, mtime, dirty: false })
    updateTitle(doc)
    for (const { window } of allDocuments()) window.webContents.send('file-saved')
    return { saved: true, path, text: content }
  } catch (error) {
    dialog.showErrorBox(t('saveFailed'), `${path}\n\n${(error as Error).message}`)
    return { saved: false }
  }
}

/** Suggest the first heading as file name, as word processors do. */
async function askWhereToSave(doc: DocumentWindow, text: string) {
  const heading = /^#{1,6}[ \t]+(.+?)[ \t#]*$/m.exec(text)?.[1]
  const name = heading?.replace(/[\\/:*?"<>|`[\]]/g, '').trim().slice(0, 60)
  const { filePath } = await dialog.showSaveDialog(doc.window, {
    defaultPath: doc.path ?? `${name || t('untitled')}.md`,
    filters: [{ name: t('markdownFiles'), extensions: ['md'] }],
  })
  return filePath || null
}

async function mayOverwrite(doc: DocumentWindow) {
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

async function exportDocument(doc: DocumentWindow, text: string, toc: TocOptions) {
  if (!doc.path) return
  const { filePath } = await dialog.showSaveDialog(doc.window, {
    defaultPath: join(dirname(doc.path), `${stem(doc.path)} (${t('exportSuffix')}).md`),
    filters: [{ name: t('markdownFiles'), extensions: ['md'] }],
  })
  if (!filePath) return
  try {
    const { markdown, problems } = await exportSingleFile(
      text,
      doc.path,
      filePath,
      readChapter,
      toc,
      t('toc'),
    )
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

const picked = (doc: DocumentWindow, path: string): PickedFile => ({
  url: encodeUrl(relativeFrom(doc.path!, path)),
  name: stem(path),
})

async function pickChapters(doc: DocumentWindow): Promise<PickedFile[]> {
  if (!doc.path) return []
  const { filePaths } = await dialog.showOpenDialog(doc.window, {
    defaultPath: dirname(doc.path),
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: t('markdownFiles'), extensions: MARKDOWN_EXTENSIONS }],
  })
  return filePaths.map((path) => picked(doc, path))
}

async function pickImage(doc: DocumentWindow): Promise<PickedFile | null> {
  if (!doc.path) return null
  const { filePaths } = await dialog.showOpenDialog(doc.window, {
    defaultPath: dirname(doc.path),
    properties: ['openFile'],
    filters: [{ name: t('images'), extensions: IMAGE_EXTENSIONS }],
  })
  return filePaths[0] ? picked(doc, filePaths[0]) : null
}

/** Pasted pictures are stored in an "images" folder next to the document. */
async function savePastedImage(doc: DocumentWindow, data: Uint8Array, mime: string) {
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

function openLink(doc: DocumentWindow, url: string, fromFile: string | null) {
  if (/^(https?|mailto):/i.test(url)) return void shell.openExternal(url)
  if (isExternal(url)) return
  const path = resolveFrom(fromFile ?? doc.path, url)
  if (!path) return
  // Never launch other files from a link: just show where they are.
  if (isMarkdown(path)) void openPath(path, doc.window)
  else shell.showItemInFolder(path)
}
