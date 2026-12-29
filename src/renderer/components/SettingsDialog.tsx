import { AppWindow, ListOrdered, type LucideIcon, Search, TableOfContents, Type, X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { isPattern, numberHeadings, type PatternName, PATTERNS, suggestStart } from '../../core/numbering'
import type { DocumentSettings } from '../../core/settings'
import { isLocale, LANGUAGES, type Messages } from '../../shared/i18n'
import type { Outline } from '../editor/types'
import { fontStack, systemFonts } from '../fonts'
import { t } from '../i18n'
import { changeSettings, useSettings } from '../settings'

const { momark } = window

type Category = 'appearance' | 'toc' | 'numbering' | 'general'

interface Group {
  title: keyof Messages
  /** Where these settings are kept. */
  note: keyof Messages
  categories: { id: Category; label: keyof Messages; icon: LucideIcon }[]
}

const GROUPS: Group[] = [
  {
    title: 'settingsDocument',
    note: 'settingsDocumentNote',
    categories: [
      { id: 'appearance', label: 'settingsAppearance', icon: Type },
      { id: 'toc', label: 'toc', icon: TableOfContents },
      { id: 'numbering', label: 'settingsNumbering', icon: ListOrdered },
    ],
  },
  {
    title: 'settingsProgram',
    note: 'settingsProgramNote',
    categories: [{ id: 'general', label: 'settingsGeneral', icon: AppWindow }],
  },
]
const CATEGORIES = GROUPS.flatMap(({ categories, note }) => categories.map((category) => ({ ...category, note })))

interface Item {
  id: string
  category: Category
  label: string
  hint: string
  control: ReactNode
}

/** Ignoring case and accents, so that "perche" finds "Perché". */
const simplify = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const LEVELS = [1, 2, 3, 4, 5, 6]
/** Minutes. */
const AUTOSAVE = [1, 2, 5, 10, 15]

interface Props {
  outline: Outline
  onSettings(settings: DocumentSettings): void
  onClose(): void
}

/** All settings. Changes apply at once, behind the dialog. */
export function SettingsDialog({ outline, onSettings, onClose }: Props) {
  const { settings, levels } = outline
  const { font, justify, toc, numbering } = settings
  const { panelOpen, importsOpen, autosave } = useSettings()
  const dialog = useRef<HTMLDialogElement>(null)
  const [category, setCategory] = useState<Category>('appearance')
  const [search, setSearch] = useState('')
  const [fonts, setFonts] = useState<string[]>([])
  const [language, setLanguage] = useState(momark.locale)

  useEffect(() => {
    dialog.current?.showModal()
    void systemFonts().then(setFonts)
    void momark.savedLanguage().then(setLanguage)
  }, [])

  const props = (id: string) => ({ id: `setting-${id}`, 'aria-describedby': `setting-${id}-hint` })
  const headingSelect = (id: string, value: number, onChange: (level: number) => void, disabled = false) => (
    <select {...props(id)} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}>
      {LEVELS.map((level) => (
        <option key={level} value={level}>
          {t('heading', { level })}
        </option>
      ))}
    </select>
  )
  const checkbox = (id: string, checked: boolean, onChange: (checked: boolean) => void) => (
    <input {...props(id)} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
  )

  const items: Item[] = [
    {
      id: 'font',
      category: 'appearance',
      label: t('font'),
      hint: t('fontHint'),
      control: (
        <select
          {...props('font')}
          value={font ?? ''}
          style={{ fontFamily: fontStack(font) }}
          onChange={(event) => onSettings({ ...settings, font: event.target.value || null })}
        >
          <option value="" style={{ fontFamily: 'var(--ui)' }}>
            {t('fontDefault')}
          </option>
          {font && !fonts.includes(font) && (
            <option value={font}>{fonts.length ? t('fontMissing', { font }) : font}</option>
          )}
          {fonts.map((name) => (
            <option key={name} value={name} style={{ fontFamily: fontStack(name) }}>
              {name}
            </option>
          ))}
        </select>
      ),
    },
    {
      id: 'justify',
      category: 'appearance',
      label: t('justify'),
      hint: t('justifyHint'),
      control: checkbox('justify', justify, (next) => onSettings({ ...settings, justify: next })),
    },
    {
      id: 'toc-depth',
      category: 'toc',
      label: t('tocDepth'),
      hint: t('tocDepthHint'),
      control: headingSelect('toc-depth', toc.maxDepth, (maxDepth) =>
        onSettings({ ...settings, toc: { ...toc, maxDepth } }),
      ),
    },
    {
      id: 'toc-self',
      category: 'toc',
      label: t('tocSelf'),
      hint: t('tocSelfHint'),
      control: checkbox('toc-self', toc.includeSelf, (includeSelf) =>
        onSettings({ ...settings, toc: { ...toc, includeSelf } }),
      ),
    },
    {
      id: 'toc-images',
      category: 'toc',
      label: t('tocFigures'),
      hint: t('tocFiguresHint'),
      control: checkbox('toc-images', toc.includeFigures, (includeFigures) =>
        onSettings({ ...settings, toc: { ...toc, includeFigures } }),
      ),
    },
    {
      id: 'numbering',
      category: 'numbering',
      label: t('numbering'),
      hint: t('numberingHint'),
      control: (
        <select
          {...props('numbering')}
          value={numbering?.pattern ?? ''}
          onChange={({ target: { value } }) => {
            const from = numbering?.from ?? suggestStart(levels)
            onSettings({ ...settings, numbering: isPattern(value) ? { pattern: value, from } : null })
          }}
        >
          <option value="">{t('numberingOff')}</option>
          {(Object.keys(PATTERNS) as PatternName[]).map((pattern) => (
            <option key={pattern} value={pattern}>
              {numberHeadings([1, 2, 3], { pattern, from: 1 }).join('  →  ')}
            </option>
          ))}
        </select>
      ),
    },
    {
      id: 'numbering-from',
      category: 'numbering',
      label: t('numberingFrom'),
      hint: t('numberingFromHint'),
      control: headingSelect(
        'numbering-from',
        numbering?.from ?? suggestStart(levels),
        (from) => numbering && onSettings({ ...settings, numbering: { ...numbering, from } }),
        !numbering,
      ),
    },
    {
      id: 'autosave',
      category: 'general',
      label: t('autosave'),
      hint: t('autosaveHint'),
      control: (
        <select
          {...props('autosave')}
          value={autosave}
          onChange={(event) => changeSettings({ autosave: Number(event.target.value) })}
        >
          <option value={0}>{t('autosaveOff')}</option>
          {AUTOSAVE.map((minutes) => (
            <option key={minutes} value={minutes}>
              {t(minutes === 1 ? 'autosaveMinute' : 'autosaveMinutes', { minutes })}
            </option>
          ))}
        </select>
      ),
    },
    {
      id: 'language',
      category: 'general',
      label: t('language'),
      hint: t(language === momark.locale ? 'languageHint' : 'languageChanged'),
      control: (
        <select
          {...props('language')}
          value={language}
          onChange={({ target: { value } }) => {
            if (isLocale(value)) void momark.saveLanguage(value).then((saved) => saved && setLanguage(value))
          }}
        >
          {Object.entries(LANGUAGES).map(([locale, name]) => (
            <option key={locale} value={locale}>
              {name}
            </option>
          ))}
        </select>
      ),
    },
    {
      id: 'panel',
      category: 'general',
      label: t('tocPanelShow'),
      hint: t('tocPanelHint'),
      control: checkbox('panel', panelOpen, (open) => changeSettings({ panelOpen: open })),
    },
    {
      id: 'imports',
      category: 'general',
      label: t('importsPanelShow'),
      hint: t('importsPanelHint'),
      control: checkbox('imports', importsOpen, (open) => changeSettings({ importsOpen: open })),
    },
  ]

  const words = simplify(search).split(/\s+/).filter(Boolean)
  const matches = ({ category: id, label, hint }: Item) => {
    const text = simplify([label, hint, t(CATEGORIES.find((other) => other.id === id)!.label)].join(' '))
    return words.every((word) => text.includes(word))
  }
  const found = words.length ? items.filter(matches) : items.filter((item) => item.category === category)
  const sections = CATEGORIES.filter(({ id }) => found.some((item) => item.category === id))

  return (
    <dialog
      ref={dialog}
      className="dialog settings"
      aria-label={t('settings')}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current.close()}
    >
      <div className="settings-layout">
        <aside>
          <h2>{t('settings')}</h2>
          <div className="settings-search">
            <Search size={16} aria-hidden />
            <input
              autoFocus
              type="search"
              placeholder={t('settingsSearch')}
              aria-label={t('settingsSearch')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                // First clear the search, then close.
                if (event.key !== 'Escape' || !search) return
                event.preventDefault()
                setSearch('')
              }}
            />
          </div>
          <nav>
            {GROUPS.map(({ title, categories }) => (
              <section key={title}>
                <h3>{t(title)}</h3>
                {categories.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-current={!words.length && id === category}
                    onClick={() => {
                      setCategory(id)
                      setSearch('')
                    }}
                  >
                    <Icon size={17} strokeWidth={1.9} aria-hidden />
                    {t(label)}
                  </button>
                ))}
              </section>
            ))}
          </nav>
        </aside>
        <div className="settings-content">
          {sections.map(({ id, label, note }) => (
            <section key={id} aria-label={t(label)}>
              <h3>{t(label)}</h3>
              <p className="settings-note">{t(note)}</p>
              {found
                .filter((item) => item.category === id)
                .map((item) => (
                  <div key={item.id} className="setting">
                    <div>
                      <label htmlFor={`setting-${item.id}`}>{item.label}</label>
                      <p id={`setting-${item.id}-hint`}>{item.hint}</p>
                    </div>
                    {item.control}
                  </div>
                ))}
            </section>
          ))}
          {!found.length && <p className="settings-none">{t('settingsNone', { text: search.trim() })}</p>}
        </div>
        <button
          type="button"
          className="tool settings-close"
          title={t('closeSettings')}
          aria-label={t('closeSettings')}
          onClick={() => dialog.current?.close()}
        >
          <X size={18} aria-hidden />
        </button>
      </div>
    </dialog>
  )
}
