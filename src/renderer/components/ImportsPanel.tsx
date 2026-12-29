import { ChevronDown, ChevronRight, FileText, FileX, Repeat } from 'lucide-react'
import { useState } from 'react'
import type { ImportNode } from '../../core/imports'
import { resolveFrom } from '../../core/paths'
import { t } from '../i18n'
import { SidePanel } from './SidePanel'

const ICONS = { missing: FileX, loop: Repeat }

interface Props {
  open: boolean
  imports: ImportNode[]
  onToggle(): void
}

/** The tree of the documents that this one imports. */
export function ImportsPanel({ open, imports, onToggle }: Props) {
  /** Branches are known by their place, as a file may be imported twice. */
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const toggleBranch = (place: string) => {
    const next = new Set(collapsed)
    if (!next.delete(place)) next.add(place)
    setCollapsed(next)
  }

  const branch = (nodes: ImportNode[], parent: string) => (
    <ul>
      {nodes.map(({ label, url, from, problem, children }, i) => {
        const place = `${parent}/${i} ${url}`
        const isOpen = !collapsed.has(place)
        const Icon = problem ? ICONS[problem] : FileText
        const Chevron = isOpen ? ChevronDown : ChevronRight
        const reason = problem && t(problem === 'loop' ? 'chapterLoop' : 'chapterMissing', { url })
        return (
          <li key={place}>
            <div className="branch">
              {children.length > 0 && (
                <button
                  type="button"
                  className="branch-toggle"
                  aria-expanded={isOpen}
                  aria-label={t(isOpen ? 'collapse' : 'expand', { name: label })}
                  onClick={() => toggleBranch(place)}
                >
                  <Chevron size={15} aria-hidden />
                </button>
              )}
              <button
                type="button"
                className={problem ? 'problem' : undefined}
                title={reason ?? resolveFrom(from, url) ?? url}
                disabled={problem === 'missing'}
                onClick={() => window.momark.openLink(url, from)}
              >
                <Icon size={15} strokeWidth={1.8} aria-hidden />
                <span>{label || url}</span>
              </button>
            </div>
            {children.length > 0 && isOpen && branch(children, place)}
          </li>
        )
      })}
    </ul>
  )

  return (
    <SidePanel
      side="right"
      open={open}
      className="imports-panel"
      title={t('imports')}
      show="importsShow"
      hide="importsHide"
      shortcut="Ctrl+Shift+D"
      onToggle={onToggle}
    >
      {imports.length ? <nav>{branch(imports, '')}</nav> : <p>{t('importsEmpty')}</p>}
    </SidePanel>
  )
}
