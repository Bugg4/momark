import '@xterm/xterm/css/xterm.css'
import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { type ITheme, Terminal } from '@xterm/xterm'
import { useEffect, useRef } from 'react'
import type { StartedTerminal } from '../../shared/api'
import { isTerminalKey } from '../terminal'

const { momark } = window

/** Dark with any theme: most command-line programs choose their colours for it. */
const THEME: ITheme = {
  background: '#1b1c1f',
  foreground: '#e4e4e2',
  cursor: '#6cc7b6',
  selectionBackground: '#3b5f58',
}

const isWindows = navigator.userAgent.includes('Windows')

interface Props {
  id: string
  visible: boolean
  /** Goes up when it should take the keyboard. */
  focus: number
  onStart(started: StartedTerminal): void
  onEnd(): void
}

/** The screen of one terminal. The program itself runs in the main process. */
export function TerminalView({ id, visible, focus, onStart, onEnd }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal | null>(null)
  const handlers = useRef({ onStart, onEnd })
  handlers.current = { onStart, onEnd }

  useEffect(() => {
    const openLink = (event: MouseEvent, url: string) => {
      if ((event.ctrlKey || event.metaKey) && /^https?:/i.test(url)) momark.openLink(url, null)
    }
    const screen = new Terminal({
      allowProposedApi: true, // For the width of emoji.
      cursorBlink: true,
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono'),
      fontSize: 14,
      linkHandler: { activate: openLink },
      scrollback: 5000,
      theme: THEME,
    })
    terminal.current = screen
    const fit = new FitAddon()
    screen.loadAddon(fit)
    screen.loadAddon(new WebLinksAddon(openLink))
    screen.loadAddon(new Unicode11Addon())
    screen.unicode.activeVersion = '11'
    screen.open(container.current!)

    // False leaves a key to the program around the terminal.
    screen.attachCustomKeyEventHandler((event) => {
      if (isTerminalKey(event)) return false
      if (!event.ctrlKey || event.altKey) return true
      const key = event.key.toLowerCase()
      // As in the terminal of Windows: copy if something is selected, else interrupt.
      const isCopy = key === 'c' && (event.shiftKey || (isWindows && screen.hasSelection()))
      if (isCopy) {
        if (event.type === 'keydown' && screen.hasSelection()) {
          void navigator.clipboard.writeText(screen.getSelection())
          screen.clearSelection()
        }
        event.preventDefault()
        return false
      }
      // The browser pastes, and the terminal receives it.
      return !(key === 'v' && (event.shiftKey || isWindows))
    })

    let closed = false
    const off = [
      momark.onTerminalData((from, data) => from === id && screen.write(data)),
      momark.onTerminalExit((from) => from === id && handlers.current.onEnd()),
    ]
    screen.onData((data) => momark.writeTerminal(id, data))
    screen.onResize(({ cols, rows }) => momark.resizeTerminal(id, cols, rows))
    fit.fit()
    void momark.startTerminal(id, screen.cols, screen.rows).then((started) => {
      if (closed) return
      if (started) handlers.current.onStart(started)
      else handlers.current.onEnd()
    })
    // Hidden, it has no size: it keeps the last one.
    const observer = new ResizeObserver(([entry]) => entry!.contentRect.height && fit.fit())
    observer.observe(container.current!)
    return () => {
      closed = true
      observer.disconnect()
      for (const stop of off) stop()
      screen.dispose()
      terminal.current = null
    }
  }, [id])

  useEffect(() => {
    if (visible) terminal.current?.focus()
  }, [visible, focus])

  return <div ref={container} className="terminal-view" hidden={!visible} />
}
