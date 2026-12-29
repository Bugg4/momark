import { ChevronDown, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { StartedTerminal } from '../../shared/api'
import { t } from '../i18n'
import { changeSettings, useSettings } from '../settings'
import { TerminalView } from './TerminalView'

const MIN_HEIGHT = 90
/** Of the window. */
const MAX_HEIGHT = 0.75

interface Props {
  open: boolean
  /** Goes up every time the terminal is asked for. */
  request: number
  onHide(): void
}

interface Session extends Partial<StartedTerminal> {
  id: string
}

const label = (text: string) => ({ title: text, 'aria-label': text })
/** Keep the keyboard where it is. */
const keepFocus = (event: React.MouseEvent) => event.preventDefault()

/** Terminals under the document. They go on working while the panel is hidden. */
export default function TerminalPanel({ open, request, onHide }: Props) {
  const { terminalHeight } = useSettings()
  const [sessions, setSessions] = useState<Session[]>([])
  const [active, setActive] = useState('')
  const [focus, setFocus] = useState(0)
  const panel = useRef<HTMLElement>(null)

  const add = () => {
    const id = crypto.randomUUID()
    setSessions((old) => [...old, { id }])
    setActive(id)
  }
  const remove = (id: string) => {
    window.momark.closeTerminal(id)
    const left = sessions.filter((session) => session.id !== id)
    setSessions(left)
    if (!left.length) onHide()
    else if (id === active) setActive(left.at(-1)!.id)
  }

  useEffect(() => {
    if (!sessions.length) add()
    setFocus((old) => old + 1)
  }, [request])

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const handle = event.currentTarget
    const bottom = panel.current!.getBoundingClientRect().bottom
    handle.setPointerCapture(event.pointerId)
    const move = ({ clientY }: PointerEvent) => {
      const height = Math.min(window.innerHeight * MAX_HEIGHT, bottom - clientY)
      changeSettings({ terminalHeight: Math.round(Math.max(MIN_HEIGHT, height)) })
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true })
  }

  return (
    <section
      ref={panel}
      className="terminal-panel"
      aria-label={t('terminal')}
      hidden={!open}
      style={{ height: `min(${terminalHeight}px, ${MAX_HEIGHT * 100}vh)` }}
    >
      <div
        className="terminal-resize"
        title={t('terminalResize')}
        onMouseDown={keepFocus}
        onPointerDown={startResize}
      />
      <header onMouseDown={keepFocus}>
        <strong>{t('terminal')}</strong>
        <div className="terminal-tabs" role="tablist">
          {sessions.map(({ id, name, folder }) => (
            <div key={id} className="terminal-tab" role="tab" aria-selected={id === active} title={folder}>
              <button
                type="button"
                onClick={() => {
                  setActive(id)
                  setFocus((old) => old + 1)
                }}
              >
                {name ?? '…'}
              </button>
              <button type="button" {...label(t('terminalClose'))} onClick={() => remove(id)}>
                <X size={13} strokeWidth={2.2} aria-hidden />
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="tool" {...label(t('terminalNew'))} onClick={add}>
          <Plus size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="tool terminal-hide"
          title={`${t('terminalHide')} (${t('terminalKey')})`}
          aria-label={t('terminalHide')}
          onClick={onHide}
        >
          <ChevronDown size={17} aria-hidden />
        </button>
      </header>
      {sessions.map(({ id }) => (
        <TerminalView
          key={id}
          id={id}
          visible={open && id === active}
          focus={focus}
          onStart={(started) =>
            setSessions((old) => old.map((session) => (session.id === id ? { ...session, ...started } : session)))
          }
          onEnd={() => remove(id)}
        />
      ))}
    </section>
  )
}
