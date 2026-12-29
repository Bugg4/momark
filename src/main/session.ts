import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { pathKey } from '../core/paths'
import type { Position } from '../shared/api'

/** A tab to open again: a file, or text that was never saved to one. */
export interface SavedTab {
  path: string | null
  draft?: string
  position?: Position
}

export interface SavedWindow {
  tabs: SavedTab[]
  /** Index of the tab on screen. */
  active: number
}

interface Session {
  windows: SavedWindow[]
  /** Paths, the last one opened first. */
  recent: string[]
}

const MAX_RECENT = 10
/** Changes come in bursts. */
const DELAY = 300

const file = () => join(app.getPath('userData'), 'session.json')

let session: Session | undefined
let timer: NodeJS.Timeout | undefined
let onRecent = () => {}

const isPosition = (value: Partial<Position> | undefined): value is Position =>
  typeof value?.top === 'number' && [value.cursor, value.anchor].every((place) => typeof place?.block === 'number')

/** What the program had open when it was last closed. A damaged file is like none. */
function read(): Session {
  try {
    const stored = JSON.parse(readFileSync(file(), 'utf8')) as Session
    return {
      recent: stored.recent.filter((path) => typeof path === 'string'),
      windows: stored.windows.map(({ tabs, active }) => ({
        active: Number(active) || 0,
        tabs: tabs
          .filter(({ path, draft }) => typeof path === 'string' || typeof draft === 'string')
          .map(({ path, draft, position }) => ({
            path: path ?? null,
            draft: path ? undefined : draft,
            position: isPosition(position) ? position : undefined,
          })),
      })),
    }
  } catch {
    return { windows: [], recent: [] }
  }
}

const current = () => (session ??= read())

/** Write what is still waiting to be written. */
export function flushSession() {
  if (!timer) return
  clearTimeout(timer)
  timer = undefined
  try {
    writeFileSync(file(), JSON.stringify(current()))
  } catch (error) {
    console.error(error) // Not worth interrupting anyone.
  }
}

function schedule() {
  timer ??= setTimeout(flushSession, DELAY)
}

export const savedWindows = () => current().windows

export function saveWindows(windows: SavedWindow[]) {
  current().windows = windows
  schedule()
}

export const recentPaths = () => current().recent

function setRecent(recent: string[]) {
  current().recent = recent
  schedule()
  onRecent()
}

const others = (path: string) => recentPaths().filter((other) => pathKey(other) !== pathKey(path))

export function addRecent(path: string) {
  if (recentPaths()[0] === path) return
  setRecent([path, ...others(path)].slice(0, MAX_RECENT))
  app.addRecentDocument(path) // For the taskbar of Windows.
}

export const forgetRecent = (path: string) => setRecent(others(path))

export function clearRecent() {
  setRecent([])
  app.clearRecentDocuments()
}

export const onRecentChange = (listener: () => void) => void (onRecent = listener)
