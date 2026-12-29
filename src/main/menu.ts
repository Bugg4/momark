import { type BaseWindow, BrowserWindow, dialog, Menu, type MenuItemConstructorOptions } from 'electron'
import type { AppCommand, TabAction } from '../shared/api'
import { LANGUAGES, type Locale } from '../shared/i18n'
import { savedLocale, saveLocale, t } from './locale'
import { IMPORT_FORMATS } from '../importers'
import { importFilters, importWithDialog, openFile } from './import'
import { baseName } from '../core/paths'
import { clearRecent, recentPaths } from './session'
import { type AppWindow, openPath, runTabAction, sendCommand, windowOf, zoom } from './windows'

export const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdown', 'txt']

export async function openWithDialog(from?: AppWindow) {
  const options: Electron.OpenDialogOptions = {
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: t('documentFiles'),
        extensions: [...MARKDOWN_EXTENSIONS, ...IMPORT_FORMATS.flatMap(({ extensions }) => extensions)],
      },
      { name: t('markdownFiles'), extensions: MARKDOWN_EXTENSIONS },
      ...importFilters(),
      { name: t('allFiles'), extensions: ['*'] },
    ],
  }
  const { filePaths } = await (from ? dialog.showOpenDialog(from.window, options) : dialog.showOpenDialog(options))
  for (const path of filePaths) await openFile(path, from)
}

export function saveLanguage(locale: Locale): boolean {
  try {
    saveLocale(locale)
    installMenu() // It shows which one is chosen.
    return true
  } catch (error) {
    dialog.showErrorBox(t('saveFailed'), (error as Error).message)
    return false
  }
}

const chooseLanguage = (locale: Locale) =>
  saveLanguage(locale) && dialog.showMessageBox({ type: 'info', message: t('languageChanged') })

export function installMenu() {
  const appWindow = (window?: BaseWindow) =>
    window instanceof BrowserWindow ? windowOf(window.webContents.id) : undefined
  const command = (
    label: string,
    name: AppCommand,
    accelerator?: string,
    extra: MenuItemConstructorOptions = {},
  ): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: (_item, window) => {
      const target = appWindow(window)
      if (target) sendCommand(target, name)
    },
    ...extra,
  })
  // The page handles these keys itself, so that they also work in text fields.
  const pageHandlesKey = { registerAccelerator: false }
  const zoomItem = (label: string, step: number, accelerator: string): MenuItemConstructorOptions => ({
    label,
    accelerator,
    ...pageHandlesKey,
    click: (_item, window) => window instanceof BrowserWindow && zoom(window, step),
  })
  const tab = (label: string, action: TabAction, accelerator: string): MenuItemConstructorOptions => ({
    label,
    accelerator,
    ...pageHandlesKey,
    click: (_item, window) => {
      const target = appWindow(window)
      if (target) runTabAction(target, action)
    },
  })

  const recent = recentPaths().map(
    (path): MenuItemConstructorOptions => ({
      label: baseName(path).replaceAll('&', '&&'), // A single one underlines a letter.
      toolTip: path,
      click: (_item, window) => void openPath(path, { from: appWindow(window) }),
    }),
  )

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: t('file'),
        submenu: [
          tab(t('newTab'), 'new', 'CmdOrCtrl+T'),
          { ...tab(t('newWindow'), 'newWindow', 'CmdOrCtrl+N'), registerAccelerator: true },
          {
            label: t('open'),
            accelerator: 'CmdOrCtrl+O',
            click: (_item, window) => void openWithDialog(appWindow(window)),
          },
          {
            label: t('recent'),
            enabled: recent.length > 0,
            submenu: [...recent, { type: 'separator' }, { label: t('recentClear'), click: clearRecent }],
          },
          { label: t('importMenu'), click: (_item, window) => void importWithDialog(appWindow(window)) },
          tab(t('reopenTab'), 'reopen', 'CmdOrCtrl+Shift+T'),
          { type: 'separator' },
          command(t('save'), 'save', 'CmdOrCtrl+S'),
          command(t('saveAs'), 'saveAs', 'CmdOrCtrl+Shift+S'),
          command(t('export'), 'export', 'CmdOrCtrl+Shift+E'),
          // Not a key that menus know. The page handles it.
          command(`${t('terminal')} (${t('terminalKey')})`, 'terminal'),
          { type: 'separator' },
          tab(t('closeTab'), 'close', 'CmdOrCtrl+W'),
          tab(t('closeWindow'), 'closeWindow', 'CmdOrCtrl+Shift+W'),
        ],
      },
      {
        label: t('edit'),
        submenu: [
          command(t('undo'), 'undo', 'CmdOrCtrl+Z', pageHandlesKey),
          command(t('redo'), 'redo', 'CmdOrCtrl+Y', pageHandlesKey),
          { type: 'separator' },
          { role: 'cut', label: t('cut') },
          { role: 'copy', label: t('copy') },
          { role: 'paste', label: t('paste') },
          { role: 'pasteAndMatchStyle', label: t('pastePlain') },
          { role: 'selectAll', label: t('selectAll') },
          { type: 'separator' },
          command(t('findMenu'), 'find', 'CmdOrCtrl+F', pageHandlesKey),
          command(t('noteAdd'), 'note', 'CmdOrCtrl+Alt+F'),
          command(t('settingsMenu'), 'settings', 'CmdOrCtrl+,'),
        ],
      },
      {
        label: t('view'),
        submenu: [
          command(`${t('viewDocument')} / ${t('viewSource')}`, 'toggleSource', 'CmdOrCtrl+/'),
          command(t('tocPanel'), 'togglePanel', 'CmdOrCtrl+Shift+L'),
          command(t('imports'), 'toggleImports', 'CmdOrCtrl+Shift+D'),
          { type: 'separator' },
          tab(t('nextTab'), 'next', 'Ctrl+Tab'),
          tab(t('previousTab'), 'previous', 'Ctrl+Shift+Tab'),
          { type: 'separator' },
          zoomItem(t('zoomIn'), 1, 'CmdOrCtrl+Plus'),
          zoomItem(t('zoomOut'), -1, 'CmdOrCtrl+-'),
          zoomItem(t('zoomReset'), 0, 'CmdOrCtrl+0'),
          { type: 'separator' },
          {
            // Whoever ends up in the wrong language must be able to find this.
            label: t('language') === 'Language' ? 'Language' : `${t('language')} / Language`,
            submenu: (Object.keys(LANGUAGES) as Locale[]).map((locale) => ({
              label: LANGUAGES[locale],
              type: 'radio',
              checked: locale === savedLocale(),
              click: () => void chooseLanguage(locale),
            })),
          },
        ],
      },
    ]),
  )
}
