import { FileText } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { RecentDocument } from '../../shared/api'
import { t } from '../i18n'

const { momark } = window

/** Shown on an empty page, until something is written. */
export function RecentDocuments({ active }: { active: boolean }) {
  const [recent, setRecent] = useState<RecentDocument[]>([])

  useEffect(() => {
    if (active) void momark.recentDocuments().then(setRecent)
  }, [active])

  if (!recent.length) return null
  return (
    <nav className="recent" aria-label={t('recent')}>
      <h2>{t('recent')}</h2>
      <ul>
        {recent.map(({ path, name, folder }) => (
          <li key={path}>
            <button type="button" title={path} onClick={() => momark.openRecent(path)}>
              <FileText size={18} strokeWidth={1.7} aria-hidden />
              <span>{name}</span>
              <small>{folder}</small>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
