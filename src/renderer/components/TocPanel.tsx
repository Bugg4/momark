import { Image } from 'lucide-react'
import type { OutlineEntry } from '../editor/types'
import { t } from '../i18n'
import { SidePanel } from './SidePanel'

interface Props {
  open: boolean
  entries: OutlineEntry[]
  onToggle(): void
  onSelect(index: number): void
}

/** The table of contents beside the document. */
export function TocPanel({ open, entries, onToggle, onSelect }: Props) {
  const top = Math.min(...entries.map((entry) => entry.depth))
  return (
    <SidePanel
      side="left"
      open={open}
      className="toc-panel"
      title={t('toc')}
      show="tocShow"
      hide="tocHide"
      shortcut="Ctrl+Shift+L"
      onToggle={onToggle}
    >
      {entries.length ? (
        <nav>
          <ol>
            {entries.map(({ kind, text, number, depth }, i) => (
              <li key={i} style={{ paddingLeft: (depth - top) * 14 }}>
                <button
                  type="button"
                  title={number ? `${number} ${text}` : text}
                  data-toc-entry={i}
                  onClick={() => onSelect(i)}
                >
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
    </SidePanel>
  )
}
