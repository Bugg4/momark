import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { dialog } from 'electron'
import { baseName, encodeUrl, stem } from '../core/paths'
import { formatOf, IMPORT_FORMATS, type ImportFormat } from '../importers'
import type { ImportedDocument, ImportNote } from '../importers/types'
import { writeDocument } from '../importers/write'
import { DEFAULT_FORMAT, saveFile } from './files'
import { t } from './locale'
import { type AppWindow, openPath } from './windows'

const IMAGE_FOLDER = 'images'

export const importFilters = () =>
  IMPORT_FORMATS.map(({ name, extensions }) => ({ name: t(name), extensions }))

export async function importWithDialog(win?: AppWindow) {
  const options: Electron.OpenDialogOptions = { properties: ['openFile'], filters: importFilters() }
  const { filePaths } = await (win ? dialog.showOpenDialog(win.window, options) : dialog.showOpenDialog(options))
  if (filePaths[0]) await openFile(filePaths[0], win)
}

/** Open a document, converting it first if it is in another format. */
export async function openFile(path: string, from?: AppWindow) {
  const format = formatOf(path)
  if (format) await importFile(path, format, from)
  else await openPath(path, { from })
}

async function importFile(source: string, format: ImportFormat, win?: AppWindow) {
  let document: ImportedDocument
  win?.window.setProgressBar(2) // Going on, for who knows how long.
  try {
    const importer = await format.load()
    document = await importer.convert(await readFile(source))
  } catch (error) {
    console.error(error)
    dialog.showErrorBox(t('importFailed', { name: baseName(source) }), t('importFailedDetail'))
    return
  } finally {
    win?.window.setProgressBar(-1)
  }

  const options: Electron.SaveDialogOptions = {
    title: t('importSaveAs'),
    defaultPath: join(dirname(source), `${stem(source)}.md`),
    filters: [{ name: t('markdownFiles'), extensions: ['md'] }],
  }
  const { filePath } = await (win ? dialog.showSaveDialog(win.window, options) : dialog.showSaveDialog(options))
  if (!filePath) return
  try {
    const addresses = await saveImages(document, filePath)
    const text = writeDocument(document, (image) => addresses.get(image) ?? '')
    await saveFile(filePath, text, DEFAULT_FORMAT)
  } catch (error) {
    dialog.showErrorBox(t('saveFailed'), `${filePath}\n\n${(error as Error).message}`)
    return
  }
  await openPath(filePath, { from: win })
  await showNotes(document.notes, baseName(source), win)
}

/** Next to the document, like the pictures that are pasted; never over other files. */
async function saveImages({ images }: ImportedDocument, documentPath: string) {
  const addresses = new Map<string, string>()
  if (!images.length) return addresses
  const folder = join(dirname(documentPath), IMAGE_FOLDER)
  await mkdir(folder, { recursive: true })
  let number = 1
  for (const { name, extension, data } of images) {
    const file = () => `${stem(documentPath)}-${number}.${extension}`
    while (existsSync(join(folder, file()))) number++
    await writeFile(join(folder, file()), data, { flag: 'wx' })
    addresses.set(name, encodeUrl(`${IMAGE_FOLDER}/${file()}`))
    number++
  }
  return addresses
}

/** Say what could not be kept, so that it can be checked. */
async function showNotes(notes: ImportNote[], name: string, win?: AppWindow) {
  if (!notes.length) return
  const options: Electron.MessageBoxOptions = {
    type: 'info',
    message: t('importDone', { name }),
    detail: [t('importCheck'), ...notes.map(({ kind, count }) => `• ${t(`note_${kind}`, { count })}`)].join('\n'),
  }
  await (win && !win.window.isDestroyed() ? dialog.showMessageBox(win.window, options) : dialog.showMessageBox(options))
}
