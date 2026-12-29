import { contextBridge, ipcRenderer } from 'electron'
import type { AppCommand, MomarkApi } from '../shared/api'
import { DEFAULT_LOCALE, type Locale } from '../shared/i18n'

const locale = process.argv.find((arg) => arg.startsWith('--momark-locale='))?.split('=')[1]

function on<T>(channel: string, listener: (value: T) => void) {
  const handler = (_event: unknown, value: T) => listener(value)
  ipcRenderer.on(channel, handler)
  return () => void ipcRenderer.off(channel, handler)
}

const api: MomarkApi = {
  locale: (locale ?? DEFAULT_LOCALE) as Locale,
  getDocument: () => ipcRenderer.invoke('document:get'),
  reloadIfChanged: () => ipcRenderer.invoke('document:reload-if-changed'),
  setDirty: (dirty) => ipcRenderer.send('document:dirty', dirty),
  newDocument: () => ipcRenderer.send('document:new'),
  openDocument: () => ipcRenderer.send('document:open'),
  save: (text, mode) => ipcRenderer.invoke('document:save', text, mode),
  exportSingleFile: (text, toc) => ipcRenderer.invoke('document:export', text, toc),
  closeWindow: () => ipcRenderer.send('window:close'),
  readChapter: (path) => ipcRenderer.invoke('chapter:read', path),
  pickChapters: () => ipcRenderer.invoke('chapter:pick'),
  pickImage: () => ipcRenderer.invoke('image:pick'),
  savePastedImage: (data, mime) => ipcRenderer.invoke('image:paste', data, mime),
  openLink: (url, fromFile) => ipcRenderer.send('link:open', url, fromFile),
  onContextMenu: (listener) => on<void>('context-menu', listener),
  showContextMenu: (labels) => ipcRenderer.send('context-menu:show', labels),
  onContextMenuChoice: (listener) => on<number>('context-menu:choice', listener),
  onCommand: (listener) => on<AppCommand>('command', listener),
  onFileSaved: (listener) => on<void>('file-saved', listener),
}

contextBridge.exposeInMainWorld('momark', api)
