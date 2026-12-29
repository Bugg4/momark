import { Check, CircleDashed, Plus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { TabInfo, TabsState } from '../../shared/api'
import { t } from '../i18n'
import { useSettings } from '../settings'

const { momark } = window

/** In words, for the document on screen. */
function SaveState({ path, dirty }: TabInfo) {
  const { autosave } = useSettings()
  // Nothing was written yet.
  if (!path && !dirty) return null
  const hint = !dirty ? path! : !path ? t('savedNever') : autosave ? t('savedSoon') : `${t('save')} (Ctrl+S)`
  return (
    <span className={dirty ? 'save-state dirty' : 'save-state'} title={hint}>
      {dirty ? <CircleDashed size={14} strokeWidth={2.2} aria-hidden /> : <Check size={14} strokeWidth={2.4} aria-hidden />}
      {t(dirty ? 'savedNot' : 'saved')}
    </span>
  )
}

export function TabStrip({ tabs, active }: TabsState) {
  const strip = useRef<HTMLDivElement>(null)
  const current = tabs.find(({ id }) => id === active)
  const dragged = useRef<number | null>(null)

  useEffect(() => {
    strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, tabs.length])

  return (
    <div className="tab-strip">
      <div ref={strip} className="tabs" role="tablist">
        {tabs.map(({ id, name, path, dirty }, index) => (
          <div
            key={id}
            className="tab"
            role="tab"
            aria-selected={id === active}
            data-tab={id}
            title={path ?? name}
            draggable
            onMouseDown={(event) => {
              if (event.button === 0) momark.selectTab(id)
              else event.preventDefault() // The middle button would start scrolling.
            }}
            onAuxClick={(event) => event.button === 1 && momark.closeTab(id)}
            onDragStart={(event) => {
              dragged.current = id
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('application/x-momark-tab', String(id))
            }}
            onDragEnter={() => {
              if (dragged.current !== null && dragged.current !== id) momark.moveTab(dragged.current, index)
            }}
            onDragOver={(event) => dragged.current !== null && event.preventDefault()}
            onDragEnd={() => (dragged.current = null)}
          >
            <span className="tab-name">{name}</span>
            {dirty && <span className="tab-dirty" role="img" aria-label={t('unsaved')} title={t('unsaved')} />}
            <button
              type="button"
              className="tab-close"
              tabIndex={-1}
              title={`${t('closeTab')} (Ctrl+W)`}
              aria-label={t('closeTab')}
              onMouseDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
              }}
              onClick={() => momark.closeTab(id)}
            >
              <X size={14} strokeWidth={2.2} aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="tool"
        title={`${t('newTab')} (Ctrl+T)`}
        aria-label={t('newTab')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => momark.runTabAction('new')}
      >
        <Plus size={17} strokeWidth={2} aria-hidden />
      </button>
      {current && <SaveState {...current} />}
    </div>
  )
}
