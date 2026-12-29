import { Image, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import type { OutlineEntry } from '../editor/types'
import { t } from '../i18n'

interface Props {
  open: boolean
  entries: OutlineEntry[]
  onToggle(): void
  onSelect(index: number): void
}

/** The table of contents beside the document. */
export function TocPanel({ open, entries, onToggle, onSelect }: Props) {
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
        {toggle}
      </header>
      {entries.length ? (
        <nav>
          <ol>
            {entries.map(({ kind, text, number, depth }, i) => (
              <li key={i} style={{ paddingLeft: (depth - top) * 14 }}>
                <button type="button" title={number ? `${number} ${text}` : text} data-toc-entry={i} onClick={() => onSelect(i)}>
                  {kind === 'figure' && <Image size={14} aria-hidden />}
                  <span>
                    {number && <span className="toc-number">{number} </span>}
                    {text}
                  </span>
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
