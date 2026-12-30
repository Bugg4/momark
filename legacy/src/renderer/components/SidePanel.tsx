import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Messages } from '../../shared/i18n'
import { t } from '../i18n'

interface Props {
  side: 'left' | 'right'
  open: boolean
  className: string
  title: string
  show: keyof Messages
  hide: keyof Messages
  shortcut: string
  onToggle(): void
  children: ReactNode
}

const ICONS = { left: [PanelLeftOpen, PanelLeftClose], right: [PanelRightOpen, PanelRightClose] } as const

/** A panel beside the document; when it is closed, only its button is left. */
export function SidePanel({ side, open, className, title, show, hide, shortcut, onToggle, children }: Props) {
  const Icon = ICONS[side][open ? 1 : 0]
  const label = t(open ? hide : show)
  const toggle = (
    <button type="button" className="tool" title={`${label} (${shortcut})`} aria-label={label} onClick={onToggle}>
      <Icon size={18} strokeWidth={1.9} aria-hidden />
    </button>
  )
  if (!open) return <aside className={`side-panel ${side} closed ${className}`}>{toggle}</aside>
  return (
    <aside className={`side-panel ${side} ${className}`} aria-label={title}>
      <header>
        <strong>{title}</strong>
        {toggle}
      </header>
      {children}
    </aside>
  )
}
