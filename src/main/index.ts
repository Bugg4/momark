import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { declareAssetScheme, serveAssets } from './assets'
import { registerIpc } from './ipc'
import { installMenu } from './menu'
import { openFile } from './import'
import { flushSession, onRecentChange } from './session'
import { allDocuments, createWindow, restoreWindows } from './windows'

/** Files passed on the command line, e.g. by double-clicking a document. */
function filesIn(args: string[], cwd: string) {
  return args
    .slice(1)
    .filter((arg) => !arg.startsWith('-'))
    .map((arg) => resolve(cwd, arg))
    .filter((path) => statSync(path, { throwIfNoEntry: false })?.isFile())
}

async function openAll(paths: string[]) {
  for (const path of paths) await openFile(path)
  if (!allDocuments().length) createWindow()
}

if (process.env.MOMARK_USER_DATA) app.setPath('userData', process.env.MOMARK_USER_DATA)
declareAssetScheme()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, args, cwd) => {
    const paths = filesIn(args, cwd)
    if (paths.length) void openAll(paths)
    else createWindow()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', flushSession)
  void app.whenReady().then(() => {
    app.setAppUserModelId('app.momark.editor')
    serveAssets()
    registerIpc()
    installMenu()
    onRecentChange(installMenu)
    void restoreWindows().then(() => openAll(filesIn(process.argv, process.cwd())))
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow()
    })
  })
}
