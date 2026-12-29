import { useSyncExternalStore } from 'react'

/**
 * Preferences for the whole program, shared by all its windows. What is about a
 * document is in the document: see core/settings.ts.
 */
export interface Settings {
  /** The table of contents, on the left. */
  panelOpen: boolean
  /** The imported documents, on the right. */
  importsOpen: boolean
  /** Minutes between a change and when it is saved by itself; 0 for never. */
  autosave: number
  /** In pixels. */
  terminalHeight: number
}

const DEFAULT_AUTOSAVE = 1
const DEFAULT_TERMINAL_HEIGHT = 280

const KEY = 'settings'
let current = read()
const listeners = new Set<() => void>()

function read(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null
    const { autosave, terminalHeight } = stored ?? {}
    return {
      panelOpen: stored?.panelOpen !== false,
      importsOpen: stored?.importsOpen !== false,
      autosave: typeof autosave === 'number' && autosave >= 0 ? autosave : DEFAULT_AUTOSAVE,
      terminalHeight: typeof terminalHeight === 'number' ? terminalHeight : DEFAULT_TERMINAL_HEIGHT,
    }
  } catch {
    // Damaged settings are not worth an error message.
    return {
      panelOpen: true,
      importsOpen: true,
      autosave: DEFAULT_AUTOSAVE,
      terminalHeight: DEFAULT_TERMINAL_HEIGHT,
    }
  }
}

export const getSettings = () => current

export function changeSettings(change: Partial<Settings>) {
  current = { ...current, ...change }
  localStorage.setItem(KEY, JSON.stringify(current))
  for (const listener of listeners) listener()
}

window.addEventListener('storage', ({ key }) => {
  if (key !== KEY) return
  current = read()
  for (const listener of listeners) listener()
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useSettings = () => useSyncExternalStore(subscribe, getSettings)

const narrowWindow = window.matchMedia('(width < 900px)')

export const useNarrowWindow = () =>
  useSyncExternalStore(
    (listener) => {
      narrowWindow.addEventListener('change', listener)
      return () => narrowWindow.removeEventListener('change', listener)
    },
    () => narrowWindow.matches,
  )
