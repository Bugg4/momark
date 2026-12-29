import { useEffect, useState } from 'react'
import type { TabAction, TabsState } from '../shared/api'
import { TabStrip } from './components/TabStrip'
import { DocumentView } from './DocumentView'
import { systemFonts } from './fonts'

const { momark } = window

/** The same keys as in Google Chrome. */
function tabShortcut({ key, ctrlKey, shiftKey, altKey, metaKey }: KeyboardEvent): TabAction | null {
  if (!ctrlKey || altKey || metaKey) return null
  if (!shiftKey && /^[1-8]$/.test(key)) return Number(key)
  switch (key.toLowerCase()) {
    case 'tab':
      return shiftKey ? 'previous' : 'next'
    case 'pagedown':
      return shiftKey ? 'moveRight' : 'next'
    case 'pageup':
      return shiftKey ? 'moveLeft' : 'previous'
    case 't':
      return shiftKey ? 'reopen' : 'new'
    case 'w':
      return shiftKey ? 'closeWindow' : 'close'
    case 'f4':
      return shiftKey ? null : 'close'
    case '9':
      return shiftKey ? null : 'last'
    default:
      return null
  }
}

/**
 * By what the key writes, not where it is: on an Italian keyboard "+" has a key
 * of its own, on others it needs Shift, or shares it with "=".
 */
function zoomShortcut({ key, code, ctrlKey, altKey, metaKey }: KeyboardEvent): -1 | 0 | 1 | null {
  if (!ctrlKey || altKey || metaKey) return null
  if (key === '+' || code === 'NumpadAdd' || (key === '=' && code === 'Equal')) return 1
  if (key === '-' || code === 'NumpadSubtract') return -1
  return key === '0' ? 0 : null
}

/** The tabs of a window. */
export function App() {
  const [state, setState] = useState<TabsState>({ tabs: [], active: 0 })

  useEffect(() => {
    const off = momark.onTabs(setState)
    void momark.getTabs().then(setState)
    const onKey = (event: KeyboardEvent) => {
      const action = tabShortcut(event)
      const zoom = zoomShortcut(event)
      if (action === null && zoom === null) return
      event.preventDefault()
      event.stopPropagation()
      if (action !== null) momark.runTabAction(action)
      else momark.zoom(zoom!)
    }
    const loadFonts = () => void systemFonts()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerup', loadFonts, { once: true })
    window.addEventListener('keyup', loadFonts, { once: true })
    return () => {
      off()
      window.removeEventListener('pointerup', loadFonts)
      window.removeEventListener('keyup', loadFonts)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])

  // Kept in the order they were opened: moving a document in the page would
  // make it lose its scroll position.
  const documents = state.tabs.map(({ id }) => id).sort((a, b) => a - b)

  return (
    <div className="app">
      <TabStrip {...state} />
      <div className="documents">
        {documents.map((id) => (
          <DocumentView key={id} id={id} active={id === state.active} />
        ))}
      </div>
    </div>
  )
}
