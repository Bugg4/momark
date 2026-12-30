import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AppCommand, MomarkApi, TabsState } from '../shared/api'
import { DEFAULT_LOCALE, type Locale } from '../shared/i18n'

const locale = process.argv.find((arg) => arg.startsWith('--momark-locale='))?.split('=')[1]

function on<T extends unknown[]>(channel: string, listener: (...values: T) => void) {
  const handler = (_event: unknown, ...values: unknown[]) => listener(...(values as T))
  ipcRenderer.on(channel, handler)
  return () => void ipcRenderer.off(channel, handler)
}

const api: MomarkApi = {
  locale: (locale ?? DEFAULT_LOCALE) as Locale,
  zoom: (step) => ipcRenderer.send('zoom', step),
  savedLanguage: () => ipcRenderer.invoke('language:get'),
  saveLanguage: (locale) => ipcRenderer.invoke('language:save', locale),
  getTabs: () => ipcRenderer.invoke('tabs:get'),
  onTabs: (listener) => on<[TabsState]>('tabs', listener),
  selectTab: (tab) => ipcRenderer.send('tabs:select', tab),
  closeTab: (tab) => ipcRenderer.send('tabs:close', tab),
  moveTab: (tab, index) => ipcRenderer.send('tabs:move', tab, index),
  runTabAction: (action) => ipcRenderer.send('tabs:action', action),
  getDocument: (tab) => ipcRenderer.invoke('document:get', tab),
  reloadIfChanged: (tab) => ipcRenderer.invoke('document:reload-if-changed', tab),
  setDirty: (tab, dirty) => ipcRenderer.send('document:dirty', tab, dirty),
  openDocument: () => ipcRenderer.send('document:open'),
  recentDocuments: () => ipcRenderer.invoke('recent:get'),
  openRecent: (path) => ipcRenderer.send('recent:open', path),
  startTerminal: (id, cols, rows) => ipcRenderer.invoke('terminal:start', id, cols, rows),
  writeTerminal: (id, data) => ipcRenderer.send('terminal:write', id, data),
  resizeTerminal: (id, cols, rows) => ipcRenderer.send('terminal:resize', id, cols, rows),
  closeTerminal: (id) => ipcRenderer.send('terminal:close', id),
  onTerminalData: (listener) => on<[string, string]>('terminal:data', listener),
  onTerminalExit: (listener) => on<[string]>('terminal:exit', listener),
  keepDraft: (tab, text) => ipcRenderer.send('document:draft', tab, text),
  setPosition: (tab, position) => ipcRenderer.send('document:position', tab, position),
  save: (tab, text, mode) => ipcRenderer.invoke('document:save', tab, text, mode),
  exportSingleFile: (tab, text) => ipcRenderer.invoke('document:export', tab, text),
  answerSaved: (tab, saved) => ipcRenderer.send('document:saved-before-closing', tab, saved),
  readChapter: (path) => ipcRenderer.invoke('chapter:read', path),
  pickChapters: (tab) => ipcRenderer.invoke('chapter:pick', tab),
  pickImage: (tab) => ipcRenderer.invoke('image:pick', tab),
  savePastedImage: (tab, data, mime) => ipcRenderer.invoke('image:paste', tab, data, mime),
  addImages: async (tab, files) => {
    const images = files.map(async (file) => {
      // Dragged from a web page, a picture has no path.
      const path = webUtils.getPathForFile(file)
      if (path) return ipcRenderer.invoke('image:add', tab, path)
      return ipcRenderer.invoke('image:paste', tab, new Uint8Array(await file.arrayBuffer()), file.type)
    })
    return (await Promise.all(images)).filter(Boolean)
  },
  openLink: (url, fromFile) => ipcRenderer.send('link:open', url, fromFile),
  onContextMenu: (listener) => on<[]>('context-menu', listener),
  showContextMenu: (labels) => ipcRenderer.send('context-menu:show', labels),
  onContextMenuChoice: (listener) => on<[number]>('context-menu:choice', listener),
  onCommand: (listener) => on<[number, AppCommand]>('command', listener),
  onFileSaved: (listener) => on<[]>('file-saved', listener),
}

contextBridge.exposeInMainWorld('momark', api)
