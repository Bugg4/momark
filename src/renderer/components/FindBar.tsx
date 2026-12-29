import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Finder, Found } from '../editor/find'
import { t } from '../i18n'

interface Props {
  finder: Finder
  /** What was selected when the bar was opened. */
  start: string
  /** Changes every time the bar is asked for. */
  request: number
  /** Changes with the document. */
  version: unknown
  onClose(): void
}

/** Finds text in the formatted document. The source has its own, by CodeMirror. */
export function FindBar({ finder, start, request, version, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [words, setWords] = useState(start)
  const [found, setFound] = useState<Found>({ current: 0, count: 0 })

  const search = (next: string) => {
    setWords(next)
    setFound(finder.search(next))
  }
  const step = (by: 1 | -1) => setFound(finder.step(by))
  const latest = useRef({ step, words })
  latest.current = { step, words }

  // Asked for again while open: start over with what is selected now.
  useEffect(() => {
    if (start) search(start)
    input.current?.focus()
    input.current?.select()
  }, [request])

  useEffect(() => {
    const timer = setTimeout(() => setFound(finder.search(latest.current.words, true)), 150)
    return () => clearTimeout(timer)
  }, [finder, version])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'F3') return
      event.preventDefault()
      latest.current.step(event.shiftKey ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      finder.clear()
    }
  }, [finder])

  const button = (label: string, shortcut: string, Icon: typeof X, onClick: () => void, disabled = false) => (
    <button
      type="button"
      className="tool"
      title={`${label} (${shortcut})`}
      aria-label={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Icon size={17} strokeWidth={2} aria-hidden />
    </button>
  )

  return (
    <div
      className="find-bar"
      role="search"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
        else if (event.key === 'Enter' && event.target === input.current) step(event.shiftKey ? -1 : 1)
        else return
        event.preventDefault()
      }}
    >
      <input
        ref={input}
        type="text"
        spellCheck={false}
        placeholder={t('find')}
        aria-label={t('find')}
        value={words}
        onChange={(event) => search(event.target.value)}
      />
      <span className={words && !found.count ? 'find-count none' : 'find-count'} aria-live="polite">
        {words && (found.count ? t('findCount', { ...found }) : t('findNone'))}
      </span>
      {button(t('findPrevious'), 'Shift+F3', ChevronUp, () => step(-1), !found.count)}
      {button(t('findNext'), 'F3', ChevronDown, () => step(1), !found.count)}
      {button(t('findClose'), 'Esc', X, onClose)}
    </div>
  )
}
