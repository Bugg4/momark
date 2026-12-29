import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { TabAction, TabsState } from '../shared/api'
import { TabStrip } from './components/TabStrip'
import { DocumentView } from './DocumentView'
import { systemFonts } from './fonts'
import { inTerminal, isTerminalKey } from './terminal'

/** Only loaded by those who use it. */
const TerminalPanel = lazy(() => import('./components/TerminalPanel'))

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

/** Keys for tabs that are more useful to the programs in the terminal. */
const LEFT_TO_TERMINAL = ['t', 'w', 'f4']

const focusDocument = () =>
  document.querySelector<HTMLElement>('.document-view:not(.hidden) .page [contenteditable="true"]')?.focus()

/** The tabs of a window. */
export function App() {
  const [state, setState] = useState<TabsState>({ tabs: [], active: 0 })

  const [terminal, setTerminal] = useState({ open: false, request: 0 })
  const hideTerminal = () => {
    setTerminal((old) => ({ ...old, open: false }))
    focusDocument()
  }

  useEffect(() => {
    // As in VS Code: from the document it goes to the terminal, from there it hides it.
    const toggleTerminal = () => {
      if (inTerminal()) hideTerminal()
      else setTerminal(({ request }) => ({ open: true, request: request + 1 }))
    }
    const offCommand = momark.onCommand((_tab, command) => command === 'terminal' && toggleTerminal())
    const off = momark.onTabs(setState)
    void momark.getTabs().then(setState)
    const onKey = (event: KeyboardEvent) => {
      if (isTerminalKey(event)) {
        event.preventDefault()
        event.stopPropagation()
        // Not behind an open dialog.
        if (!event.repeat && !document.querySelector('dialog[open]')) toggleTerminal()
        return
      }
      if (inTerminal(event.target) && LEFT_TO_TERMINAL.includes(event.key.toLowerCase())) return
      const action = tabShortcut(event)
      const zoom = zoomShortcut(event)
      if (action === null && zoom === null) return
      event.preventDefault()
      event.stopPropagation()
      if (action !== null) momark.runTabAction(action)
      else momark.zoom(zoom!)
    }
    // Links can be opened while Ctrl is held: document.css shows the hand.
    const showCtrl = (event: Event) => {
      const { ctrlKey = false } = event as Partial<KeyboardEvent & MouseEvent>
      document.documentElement.classList.toggle('ctrl-held', ctrlKey)
    }
    // Moving the mouse tells it too, if the key was pressed in another window.
    const ctrlEvents = ['keydown', 'keyup', 'mousemove', 'blur']
    for (const name of ctrlEvents) window.addEventListener(name, showCtrl, true)
    const loadFonts = () => void systemFonts()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerup', loadFonts, { once: true })
    window.addEventListener('keyup', loadFonts, { once: true })
    return () => {
      off()
      offCommand()
      for (const name of ctrlEvents) window.removeEventListener(name, showCtrl, true)
      window.removeEventListener('pointerup', loadFonts)
      window.removeEventListener('keyup', loadFonts)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])

  // Kept in the order they were opened: moving a document in the page would
  // make it lose its scroll position.
  // Those opened again from the last time are only read when they are needed.
  const shown = useRef(new Set<number>())
  shown.current.add(state.active)
  const documents = state.tabs
    .filter(({ id, dirty }) => shown.current.has(id) || dirty)
    .sort((a, b) => a.id - b.id)

  return (
    <div className="app">
      <TabStrip {...state} />
      <div className="documents">
        {documents.map(({ id, path, dirty }) => (
          <DocumentView key={id} id={id} active={id === state.active} blank={!path && !dirty} unsaved={dirty} watch={terminal.request > 0} />
        ))}
      </div>
      {terminal.request > 0 && (
        <Suspense>
          <TerminalPanel {...terminal} onHide={hideTerminal} />
        </Suspense>
      )}
    </div>
  )
}
