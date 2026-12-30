import { Menu, type MenuItemConstructorOptions } from 'electron'
import { t } from './locale'
import type { AppWindow } from './windows'

/** Electron has no right-click menu of its own: add clipboard and spelling. */
export function showContextMenu(win: AppWindow, labels: string[]) {
  const { window, menuParams } = win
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
