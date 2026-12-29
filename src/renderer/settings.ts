import { useSyncExternalStore } from 'react'
import { DEFAULT_TOC_OPTIONS, type TocOptions } from '../core/toc'

/** Preferences for the whole program, shared by all its windows. */
export interface Settings {
  panelOpen: boolean
  toc: TocOptions
}

const KEY = 'settings'
let current = read()
const listeners = new Set<() => void>()

function read(): Settings {
  let stored: { panelOpen?: unknown; toc?: Partial<Record<keyof TocOptions, unknown>> } = {}
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    // Damaged settings are not worth an error message.
  }
  const { maxDepth, includeSelf, includeFigures } = stored.toc ?? {}
  return {
    panelOpen: stored.panelOpen !== false,
    toc: {
      maxDepth: [1, 2, 3, 4, 5, 6].includes(maxDepth as number)
        ? (maxDepth as number)
        : DEFAULT_TOC_OPTIONS.maxDepth,
      includeSelf: includeSelf === true,
      includeFigures: includeFigures === true,
    },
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
