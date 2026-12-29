import { type BaseWindow, BrowserWindow, dialog, Menu, type MenuItemConstructorOptions } from 'electron'
import type { AppCommand } from '../shared/api'
import { LANGUAGES, type Locale } from '../shared/i18n'
import { currentLocale, saveLocale, t } from './locale'
import { createWindow, openPath, sendCommand } from './windows'

export const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdown', 'txt']

export async function openWithDialog(from?: BrowserWindow) {
  const options: Electron.OpenDialogOptions = {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: t('markdownFiles'), extensions: MARKDOWN_EXTENSIONS },
      { name: t('allFiles'), extensions: ['*'] },
    ],
  }
  const { filePaths } = await (from ? dialog.showOpenDialog(from, options) : dialog.showOpenDialog(options))
  for (const path of filePaths) await openPath(path, from)
}

async function chooseLanguage(locale: Locale) {
  try {
    saveLocale(locale)
    await dialog.showMessageBox({ type: 'info', message: t('languageChanged') })
  } catch (error) {
    dialog.showErrorBox(t('saveFailed'), (error as Error).message)
  }
}

export function installMenu() {
  const asBrowser = (window?: BaseWindow) => (window instanceof BrowserWindow ? window : undefined)
  const command = (
    label: string,
    name: AppCommand,
    accelerator: string,
    extra: MenuItemConstructorOptions = {},
  ): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: (_item, window) => {
      const target = asBrowser(window)
      if (target) sendCommand(target, name)
    },
    ...extra,
  })
  // The page handles these keys itself, so that they also work in text fields.
  const pageHandlesKey = { registerAccelerator: false }

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: t('file'),
        submenu: [
          { label: t('new'), accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
          {
            label: t('open'),
            accelerator: 'CmdOrCtrl+O',
            click: (_item, window) => void openWithDialog(asBrowser(window)),
          },
          { type: 'separator' },
          command(t('save'), 'save', 'CmdOrCtrl+S'),
          command(t('saveAs'), 'saveAs', 'CmdOrCtrl+Shift+S'),
          command(t('export'), 'export', 'CmdOrCtrl+Shift+E'),
          { type: 'separator' },
          { role: 'close', label: t('close') },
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
        ],
      },
      {
        label: t('view'),
        submenu: [
          command(`${t('viewDocument')} / ${t('viewSource')}`, 'toggleSource', 'CmdOrCtrl+/'),
          command(t('tocPanel'), 'togglePanel', 'CmdOrCtrl+Shift+L'),
          { type: 'separator' },
          { role: 'zoomIn', label: t('zoomIn') },
          { role: 'zoomOut', label: t('zoomOut') },
          { role: 'resetZoom', label: t('zoomReset') },
          { type: 'separator' },
          {
            // Whoever ends up in the wrong language must be able to find this.
            label: t('language') === 'Language' ? 'Language' : `${t('language')} / Language`,
            submenu: (Object.keys(LANGUAGES) as Locale[]).map((locale) => ({
              label: LANGUAGES[locale],
              type: 'radio',
              checked: locale === currentLocale(),
              click: () => void chooseLanguage(locale),
            })),
          },
        ],
      },
    ]),
  )
}
