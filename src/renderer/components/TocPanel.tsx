import { Image, PanelLeftClose, PanelLeftOpen, Settings2 } from 'lucide-react'
import { useState } from 'react'
import type { TocOptions } from '../../core/toc'
import type { OutlineEntry } from '../editor/types'
import { t } from '../i18n'

interface Props {
  open: boolean
  entries: OutlineEntry[]
  options: TocOptions
  onToggle(): void
  onOptions(options: TocOptions): void
  onSelect(index: number): void
}

/** The table of contents beside the document. */
export function TocPanel({ open, entries, options, onToggle, onOptions, onSelect }: Props) {
  const [showOptions, setShowOptions] = useState(false)
  const Toggle = open ? PanelLeftClose : PanelLeftOpen
  const label = t(open ? 'tocHide' : 'tocShow')
  const toggle = (
    <button type="button" className="tool" title={`${label} (Ctrl+Shift+L)`} aria-label={label} onClick={onToggle}>
      <Toggle size={18} strokeWidth={1.9} aria-hidden />
    </button>
  )
  if (!open) return <aside className="toc-panel closed">{toggle}</aside>

  const top = Math.min(...entries.map((entry) => entry.depth))
  return (
    <aside className="toc-panel" aria-label={t('tocPanel')}>
      <header>
        <strong>{t('toc')}</strong>
        <button
          type="button"
          className="tool"
          title={t('tocOptions')}
          aria-label={t('tocOptions')}
          aria-expanded={showOptions}
          onClick={() => setShowOptions(!showOptions)}
        >
          <Settings2 size={18} strokeWidth={1.9} aria-hidden />
        </button>
        {toggle}
      </header>
      {showOptions && (
        <div className="toc-options">
          <label>
            {t('tocDepth')}
            <select
              value={options.maxDepth}
              onChange={(event) => onOptions({ ...options, maxDepth: Number(event.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6].map((level) => (
                <option key={level} value={level}>
                  {t('heading', { level })}
                </option>
              ))}
            </select>
          </label>
          {(['includeSelf', 'includeFigures'] as const).map((name) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={options[name]}
                onChange={(event) => onOptions({ ...options, [name]: event.target.checked })}
              />
              {t(name === 'includeSelf' ? 'tocSelf' : 'tocFigures')}
            </label>
          ))}
        </div>
      )}
      {entries.length ? (
        <nav>
          <ol>
            {entries.map(({ kind, text, depth }, i) => (
              <li key={i} style={{ paddingLeft: (depth - top) * 14 }}>
                <button type="button" title={text} data-toc-entry={i} onClick={() => onSelect(i)}>
                  {kind === 'figure' && <Image size={14} aria-hidden />}
                  <span>{text}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      ) : (
        <p>{t('tocEmpty')}</p>
      )}
    </aside>
  )
}
