import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { app, dialog, type WebContents } from 'electron'
import type * as NodePty from 'node-pty'
import type { StartedTerminal } from '../shared/api'
import { t } from './locale'
import type { AppWindow } from './windows'

/** Native code cannot be bundled: electron-builder.yml puts it next to the program. */
const loadPty = () =>
  createRequire(import.meta.url)(app.isPackaged ? join(process.resourcesPath, 'node-pty') : 'node-pty') as typeof NodePty

/** Output comes in many small pieces. */
const BATCH = 8

/** The programs of each page, by the name that the page gave them. */
const running = new Map<WebContents, Map<string, NodePty.IPty>>()

function shell(): [program: string, args: string[]] {
  if (process.platform === 'win32') return ['powershell.exe', ['-NoLogo']]
  // On a Mac, only a login shell knows where programs are.
  return [process.env.SHELL || '/bin/sh', process.platform === 'darwin' ? ['-l'] : []]
}

/** Without what only concerns this program. */
function environment() {
  const own = /^(ELECTRON|MOMARK|npm_|INIT_CWD|NODE_ENV)/
  const kept = Object.entries(process.env).filter(([name]) => !own.test(name))
  return { ...Object.fromEntries(kept), TERM_PROGRAM: 'MoMark', COLORTERM: 'truecolor' }
}

/** The folder of the document on screen, or the user's documents if it has none yet. */
function folderOf({ tabs, active }: AppWindow) {
  const path = tabs.find(({ id }) => id === active)?.path
  const folder = path && dirname(path)
  return folder && statSync(folder, { throwIfNoEntry: false })?.isDirectory() ? folder : app.getPath('documents')
}

export function startTerminal(win: AppWindow, id: string, cols: number, rows: number): StartedTerminal | null {
  const page = win.window.webContents
  const folder = folderOf(win)
  let terminal: NodePty.IPty
  try {
    const [program, args] = shell()
    terminal = loadPty().spawn(program, args, { name: 'xterm-256color', cols, rows, cwd: folder, env: environment() })
  } catch (error) {
    dialog.showErrorBox(t('terminalFailed'), (error as Error).message)
    return null
  }

  const own = running.get(page) ?? new Map<string, NodePty.IPty>()
  if (!running.has(page)) {
    running.set(page, own)
    // When the page is closed or loaded again, nobody is left to use them.
    page.once('destroyed', () => stopAll(page))
    page.on('did-navigate', () => stopAll(page))
  }
  own.set(id, terminal)

  let waiting = ''
  let timer: NodeJS.Timeout | undefined
  const flush = () => {
    timer = undefined
    if (waiting && !page.isDestroyed()) page.send('terminal:data', id, waiting)
    waiting = ''
  }
  terminal.onData((data) => {
    waiting += data
    timer ??= setTimeout(flush, BATCH)
  })
  terminal.onExit(() => {
    clearTimeout(timer)
    flush()
    if (own.delete(id) && !page.isDestroyed()) page.send('terminal:exit', id)
  })
  return { folder, name: basename(folder) || folder }
}

const find = ({ window }: AppWindow, id: string) => running.get(window.webContents)?.get(id)

export const writeTerminal = (win: AppWindow, id: string, data: string) => find(win, id)?.write(data)

export function resizeTerminal(win: AppWindow, id: string, cols: number, rows: number) {
  try {
    if (cols > 0 && rows > 0) find(win, id)?.resize(cols, rows)
  } catch {
    // It has just ended.
  }
}

function stop(terminal: NodePty.IPty) {
  try {
    terminal.kill()
  } catch {
    // It has just ended.
  }
}

export function closeTerminal(win: AppWindow, id: string) {
  const terminal = find(win, id)
  if (!terminal) return
  running.get(win.window.webContents)?.delete(id)
  stop(terminal)
}

function stopAll(page: WebContents) {
  const own = running.get(page)
  if (!own) return
  const terminals = [...own.values()]
  own.clear()
  for (const terminal of terminals) stop(terminal)
}
