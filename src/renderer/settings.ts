import { useSyncExternalStore } from 'react'

/**
 * Preferences for the whole program, shared by all its windows. What is about a
 * document is in the document: see core/settings.ts.
 */
export interface Settings {
  panelOpen: boolean
}

const KEY = 'settings'
let current = read()
const listeners = new Set<() => void>()

function read(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { panelOpen?: unknown } | null
    return { panelOpen: stored?.panelOpen !== false }
  } catch {
    return { panelOpen: true } // Damaged settings are not worth an error message.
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
