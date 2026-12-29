import { Image, PanelLeftClose, PanelLeftOpen, Settings2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isPattern, PATTERNS, suggestStart } from '../../core/numbering'
import type { DocumentSettings } from '../../core/settings'
import type { Outline } from '../editor/types'
import { fontStack, systemFonts } from '../fonts'
import { t } from '../i18n'

interface Props {
  open: boolean
  outline: Outline
  onToggle(): void
  onSettings(settings: DocumentSettings): void
  onSelect(index: number): void
}

/** The table of contents beside the document. */
export function TocPanel({ open, outline, onToggle, onSettings, onSelect }: Props) {
  const { entries, settings, levels } = outline
  const { font, toc, numbering } = settings
  const [showOptions, setShowOptions] = useState(false)
  const [fonts, setFonts] = useState<string[]>([])
  useEffect(() => {
    if (showOptions) void systemFonts().then(setFonts)
  }, [showOptions])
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
            {t('font')}
            <select
              value={font ?? ''}
              style={{ fontFamily: fontStack(font) }}
              onChange={(event) => onSettings({ ...settings, font: event.target.value || null })}
            >
              <option value="" style={{ fontFamily: 'var(--ui)' }}>
                {t('fontDefault')}
              </option>
              {font && fonts.length > 0 && !fonts.includes(font) && (
                <option value={font}>{t('fontMissing', { font })}</option>
              )}
              {font && !fonts.length && <option value={font}>{font}</option>}
              {fonts.map((name) => (
                <option key={name} value={name} style={{ fontFamily: fontStack(name) }}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('tocDepth')}
            <select
              value={toc.maxDepth}
              onChange={(event) => onSettings({ ...settings, toc: { ...toc, maxDepth: Number(event.target.value) } })}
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
                checked={toc[name]}
                onChange={(event) => onSettings({ ...settings, toc: { ...toc, [name]: event.target.checked } })}
              />
              {t(name === 'includeSelf' ? 'tocSelf' : 'tocFigures')}
            </label>
          ))}
          <label>
            {t('numbering')}
            <select
              value={numbering?.pattern ?? ''}
              onChange={({ target: { value } }) => {
                const from = numbering?.from ?? suggestStart(levels)
                onSettings({ ...settings, numbering: isPattern(value) ? { pattern: value, from } : null })
              }}
            >
              <option value="">{t('numberingOff')}</option>
              {Object.keys(PATTERNS).map((name) => (
                <option key={name} value={name}>
                  {name === 'outline' ? 'I. → A. → 1. → a.' : name}
                </option>
              ))}
            </select>
          </label>
          {numbering && (
            <label>
              {t('numberingFrom')}
              <select
                value={numbering.from}
                onChange={(event) =>
                  onSettings({ ...settings, numbering: { ...numbering, from: Number(event.target.value) } })
                }
              >
                {[1, 2, 3, 4, 5, 6].map((level) => (
                  <option key={level} value={level}>
                    {t('heading', { level })}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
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
