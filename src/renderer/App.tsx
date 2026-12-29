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

/** The tabs of a window. */
export function App() {
  const [state, setState] = useState<TabsState>({ tabs: [], active: 0 })

  useEffect(() => {
    const off = momark.onTabs(setState)
    void momark.getTabs().then(setState)
    const onKey = (event: KeyboardEvent) => {
      const action = tabShortcut(event)
      if (action === null) return
      event.preventDefault()
      event.stopPropagation()
      momark.runTabAction(action)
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
