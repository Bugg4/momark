import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { pathKey, resolveFrom } from '../core/paths'
import { DEFAULT_SETTINGS } from '../core/settings'
import type { AppCommand, OpenedDocument, Position, SaveMode } from '../shared/api'
import { FindBar } from './components/FindBar'
import { ImportsPanel } from './components/ImportsPanel'
import { LinkDialog } from './components/LinkDialog'
import { RecentDocuments } from './components/RecentDocuments'
import { SettingsDialog } from './components/SettingsDialog'
import { TextDialog } from './components/TextDialog'
import { TocPanel } from './components/TocPanel'
import { Toolbar } from './components/Toolbar'
import { FormattedEditor } from './editor/formatted'
import { SourceEditor } from './editor/source'
import { flash } from './editor/flash'
import type { DocumentEditor, EditorHost, FormatState, MenuItem, Outline, TextQuestion } from './editor/types'
import { fontStack } from './fonts'
import { t } from './i18n'
import { inTerminal } from './terminal'
import { changeSettings, getSettings, useNarrowWindow, useSettings } from './settings'

const { momark } = window

/** Keep the old value if nothing changed, so that nothing is drawn again. */
const unlessSame =
  <T,>(next: T) =>
  (old: T) =>
    JSON.stringify(old) === JSON.stringify(next) ? old : next

/** Wait until the user stops scrolling or writing. */
const POSITION_DELAY = 600
const WATCH_INTERVAL = 1000

interface Props {
  /** Of the tab it is in. */
  id: number
  /** Whether it is the tab on screen. */
  active: boolean
  /** Nothing was written in it yet. */
  blank: boolean
  unsaved: boolean
  /** Programs in the terminal may change files at any time. */
  watch: boolean
}

/** A document with its tools. It stays alive, hidden, while other tabs are on screen. */
export function DocumentView({ id, active, blank, unsaved, watch }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const editor = useRef<DocumentEditor | null>(null)
  const path = useRef<string | null>(null)
  /** Text as it is on disk. */
  const savedText = useRef('')
  /** The text the editor started from is not saved, e.g. edits made before switching view. */
  const startedDirty = useRef(false)
  const dirty = useRef(false)
  const busy = useRef(false)
  const closed = useRef(false)
  const isActive = useRef(active)
  isActive.current = active

  const [sourceMode, setSourceMode] = useState(false)
  const [format, setFormat] = useState<FormatState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [linkDialog, setLinkDialog] = useState<{ href: string; text: string; existing: boolean } | null>(null)

  const [question, setQuestion] = useState<TextQuestion | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [finding, setFinding] = useState<{ start: string; request: number } | null>(null)
  /** Goes up with every change, while something is being looked for. */
  const [version, setVersion] = useState(0)
  const isFinding = useRef(false)
  isFinding.current = finding !== null
  /** Said once, until it works again. */
  const autosaveFailed = useRef(false)
  const [outline, setOutline] = useState<Outline>({
    entries: [],
    imports: [],
    settings: DEFAULT_SETTINGS,
    levels: [],
  })
  const settings = useSettings()
  // Two panels would leave no room for the text.
  const narrow = useNarrowWindow()
  const [importsOverride, setImportsOverride] = useState(false)
  const importsOpen = narrow ? importsOverride : settings.importsOpen

  const updateDirty = useCallback(() => {
    const now = startedDirty.current || (editor.current?.isChanged() ?? false)
    if (now === dirty.current) return
    dirty.current = now
    momark.setDirty(id, now)
  }, [id])

  /** Put `text` in a new editor. Falls back to source if it cannot be shown formatted. */
  const show = useCallback(
    async (text: string, source: boolean, start?: Position) => {
      const host: EditorHost = {
        getPath: () => path.current,
        onChange: updateDirty,
        onFormat: (next) => setFormat(unlessSame<FormatState | null>(next)),
        onPasteImage: (file) => void commands.current.pasteImage(file),
        onDropFiles: (files, at) => void commands.current.dropFiles(files, at),
        onOutline: (next) => {
          setOutline(unlessSame(next))
          setVersion((old) => (isFinding.current ? old + 1 : old))
        },
        onHeadingClick: (index) => {
          const entry = container.current?.closest('.document-view')?.querySelector(`.toc-panel [data-toc-entry="${index}"]`)
          if (!entry) return
          entry.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          flash(entry)
        },
        ask: setQuestion,
      }
      const position = editor.current?.getPosition() ?? start
      editor.current?.destroy()
      editor.current = null
      const parent = container.current!
      parent.replaceChildren()
      setFormat(null)
      startedDirty.current = text !== savedText.current
      if (!source) {
        try {
          const created = await FormattedEditor.create(parent, text, host)
          if (closed.current) return created.destroy()
          editor.current = created
        } catch (error) {
          console.error(error)
          setNotice(t('sourceOnly'))
        }
      }
      editor.current ??= new SourceEditor(parent, text, host)
      setSourceMode(editor.current instanceof SourceEditor)
      if (editor.current instanceof SourceEditor) setFinding(null)
      if (position) editor.current.restorePosition(position)
      else parent.scrollTop = 0
      updateDirty()
      // The change may come from a program in the terminal, which is being used.
      if (isActive.current && !inTerminal()) editor.current.focus()
    },
    [updateDirty],
  )

  const open = useCallback(
    async (document: OpenedDocument, source: boolean) => {
      path.current = document.path
      savedText.current = document.text
      await show(document.draft ?? document.text, source, document.position)
    },
    [show],
  )

  /** Ignore clicks and keys while something is still going on. */
  const exclusive = async <T,>(task: () => Promise<T>): Promise<T | undefined> => {
    if (busy.current) return
    busy.current = true
    try {
      return await task()
    } finally {
      busy.current = false
    }
  }

  const save = async (mode: SaveMode = 'save'): Promise<boolean> => {
    const current = editor.current
    if (!current) return false
    const text = current.getText()
    const before = path.current
    // Typing may continue while the file is written: note what was saved.
    const checkpoint = current.markSaved
    const result = await momark.save(id, text, mode)
    if (!result.saved) {
      if (mode === 'autosave' && !result.later && !autosaveFailed.current) {
        autosaveFailed.current = true
        setNotice(t('autosaveFailed'))
      }
      return false
    }
    autosaveFailed.current = false
    path.current = result.path
    savedText.current = result.text
    const moved = before !== result.path
    if (current.getText() === text) {
      if (moved && before) await show(result.text, current instanceof SourceEditor)
      else {
        startedDirty.current = false
        checkpoint()
      }
    } else {
      startedDirty.current = true
    }
    dirty.current = false // The main process already assumes this.
    updateDirty()
    void editor.current?.refreshChapters()
    return true
  }

  const autosave = async () => {
    if (busy.current || !dirty.current || !editor.current) return
    if (path.current) await exclusive(() => save('autosave'))
    else momark.keepDraft(id, editor.current.getText())
  }

  const saveBeforeClosing = async () => {
    while (busy.current) await new Promise((resolve) => setTimeout(resolve, 20))
    return (await exclusive(() => save())) ?? false
  }

  /** Relative paths need a folder to be relative to. */
  const ensureSaved = async () => path.current !== null || (await save('saveFirst'))

  const toggleSource = () =>
    exclusive(async () => {
      if (editor.current) await show(editor.current.getText(), !(editor.current instanceof SourceEditor))
    })

  const importChapters = () =>
    exclusive(async () => {
      if (!(await ensureSaved())) return
      const files = await momark.pickChapters(id)
      const self = pathKey(path.current!)
      const others = files.filter(({ url }) => pathKey(resolveFrom(path.current, url) ?? '') !== self)
      if (others.length < files.length) setNotice(t('importSelf'))
      if (others.length) editor.current?.insertIncludes(others)
    })

  const insertImage = () =>
    exclusive(async () => {
      if (!(await ensureSaved())) return
      const file = await momark.pickImage(id)
      if (file) editor.current?.insertImage(file)
    })

  const pasteImage = (file: File) =>
    exclusive(async () => {
      if (!(await ensureSaved())) return
      const saved = await momark.savePastedImage(id, new Uint8Array(await file.arrayBuffer()), file.type)
      if (saved) editor.current?.insertImage(saved)
    })

  const dropFiles = (files: File[], at: number) =>
    exclusive(async () => {
      if (!(await ensureSaved())) return
      const images = await momark.addImages(id, files)
      if (images.length) editor.current?.insertImages(images, at)
      if (images.length < files.length) setNotice(t('dropFailed'))
    })

  const find = () => {
    const current = editor.current
    if (current instanceof SourceEditor) return current.find()
    if (!(current instanceof FormattedEditor)) return
    const start = current.selectedText().trim()
    setFinding((old) => ({ start: start.length <= 100 ? start : '', request: (old?.request ?? 0) + 1 }))
  }

  const editLink = () => {
    const current = editor.current
    if (!(current instanceof FormattedEditor)) return
    const link = format?.link
    setLinkDialog({
      href: link?.href ?? '',
      text: link?.text ?? current.selectedText(),
      existing: Boolean(link),
    })
  }

  const run = (command: AppCommand) => {
    switch (command) {
      case 'save':
        return void exclusive(() => save())
      case 'saveAs':
        return void exclusive(() => save('saveAs'))
      case 'saveBeforeClosing':
        return void saveBeforeClosing().then((saved) => momark.answerSaved(id, saved))
      case 'export':
        return void exclusive(async () => {
          if (await ensureSaved()) await momark.exportSingleFile(id, editor.current!.getText())
        })
      case 'toggleSource':
        return void toggleSource()
      case 'togglePanel':
        return changeSettings({ panelOpen: !getSettings().panelOpen })
      case 'toggleImports':
        // In a small window it is opened for a moment, not for good.
        if (narrow) return setImportsOverride(!importsOpen)
        return changeSettings({ importsOpen: !importsOpen })
      case 'note':
        return editor.current instanceof FormattedEditor ? editor.current.addNote() : undefined
      case 'find':
        return find()
      case 'settings':
        return setSettingsOpen(true)
      case 'undo':
        return editor.current?.undo()
      case 'redo':
        return editor.current?.redo()
    }
  }

  /** Other programs, or other tabs, may have changed the document or its chapters. */
  const checkFiles = async () => {
    if (busy.current || !editor.current) return
    const changed = await momark.reloadIfChanged(id)
    if (changed && !dirty.current) await open(changed, editor.current instanceof SourceEditor)
    else await editor.current?.refreshChapters()
  }

  // Listeners are registered once but must always reach the latest functions.
  const commands = useRef({ run, pasteImage, dropFiles, editLink, checkFiles, autosave })
  commands.current = { run, pasteImage, dropFiles, editLink, checkFiles, autosave }

  useEffect(() => {
    closed.current = false
    void momark.getDocument(id).then((document) => {
      if (!closed.current) return open(document, false)
    })

    // The native menu is shown by the main process, which asks what to add to it.
    let clicked: Element | null = null
    let items: MenuItem[] = []
    const onMouseMenu = ({ target }: MouseEvent) => void (clicked = target instanceof Element ? target : null)
    const offMenu = momark.onContextMenu(() => {
      if (!isActive.current) return
      const entry = clicked?.closest<HTMLElement>('[data-toc-entry]')?.dataset.tocEntry
      if (!clicked || !editor.current) items = []
      else items = entry ? editor.current.menuForEntry(Number(entry)) : editor.current.menuFor(clicked)
      momark.showContextMenu(items.map((item) => item.label))
    })
    const offMenuChoice = momark.onContextMenuChoice((index) => isActive.current && items[index]?.run())
    const onFocus = () => void commands.current.checkFiles()
    const onKey = (event: KeyboardEvent) => {
      if (!isActive.current || event.defaultPrevented) return
      if (!event.ctrlKey || event.shiftKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key !== 'k' && key !== 'f') return
      event.preventDefault()
      // Behind an open dialog there is nothing to do.
      if (document.querySelector('dialog[open]')) return
      if (key === 'k') commands.current.editLink()
      else commands.current.run('find')
    }
    const offCommand = momark.onCommand((tab, command) => tab === id && commands.current.run(command))
    const offSaved = momark.onFileSaved(() => void editor.current?.refreshChapters())
    window.addEventListener('contextmenu', onMouseMenu, true)
    window.addEventListener('focus', onFocus)
    window.addEventListener('keydown', onKey)
    return () => {
      closed.current = true
      editor.current?.destroy()
      editor.current = null
      offCommand()
      offSaved()
      offMenu()
      offMenuChoice()
      window.removeEventListener('contextmenu', onMouseMenu, true)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('keydown', onKey)
    }
  }, [id, open])

  // Before the next key can arrive: it must not get lost.
  useLayoutEffect(() => {
    if (active) {
      editor.current?.resume()
      void commands.current.checkFiles()
    } else {
      // An open dialog would keep the other tabs from working.
      setLinkDialog(null)
      setQuestion(null)
      setSettingsOpen(false)
      setFinding(null)
    }
  }, [active])

  useEffect(() => {
    if (!unsaved || !settings.autosave) return
    const timer = setInterval(() => void commands.current.autosave(), settings.autosave * 60_000)
    return () => clearInterval(timer)
  }, [unsaved, settings.autosave])

  useEffect(() => {
    if (!active || !watch) return
    const timer = setInterval(() => void commands.current.checkFiles(), WATCH_INTERVAL)
    // Programs in the terminal should find the latest text.
    const onFocus = ({ target }: FocusEvent) => {
      if (getSettings().autosave && inTerminal(target)) void commands.current.autosave()
    }
    window.addEventListener('focusin', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focusin', onFocus)
    }
  }, [active, watch])

  // To come back here at the next start.
  useEffect(() => {
    if (!active) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const report = () => {
      clearTimeout(timer)
      timer = undefined
      if (editor.current) momark.setPosition(id, editor.current.getPosition())
    }
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(report, POSITION_DELAY)
    }
    const moves = ['scroll', 'keyup', 'pointerup'] as const
    for (const name of moves) window.addEventListener(name, later, { capture: true, passive: true })
    window.addEventListener('pagehide', report)
    return () => {
      if (timer) report()
      for (const name of moves) window.removeEventListener(name, later, true)
      window.removeEventListener('pagehide', report)
    }
  }, [id, active])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(timer)
  }, [notice])

  const formatted = () => (editor.current instanceof FormattedEditor ? editor.current : null)
  const finder = sourceMode ? undefined : formatted()?.finder

  return (
    <div className={active ? 'document-view' : 'document-view hidden'} inert={!active}>
      <Toolbar
        format={format}
        sourceMode={sourceMode}
        onNew={() => momark.runTabAction('new')}
        onOpen={momark.openDocument}
        onCommand={run}
        onFormat={(action) => formatted()?.apply(action)}
        onTableFits={(fits) => formatted()?.setTableFits(fits)}
        onAlign={(alignment) => formatted()?.setAlignment(alignment)}
        onHeading={(level) => formatted()?.setHeading(level)}
        onLink={editLink}
        onImage={insertImage}
        onToc={() => editor.current?.insertToc()}
        onImport={importChapters}
      />
      <div className="body">
        <TocPanel
          open={settings.panelOpen}
          entries={outline.entries}
          onToggle={() => run('togglePanel')}
          onSelect={(index) => editor.current?.reveal(index)}
        />
        <div className="page-area">
          <main
            ref={container}
            className={['page', sourceMode && 'source', outline.settings.justify && 'justified'].filter(Boolean).join(' ')}
            style={{ '--document-font': fontStack(outline.settings.font) } as CSSProperties}
          />
          {blank && !sourceMode && <RecentDocuments active={active} />}
          {finding && finder && (
            <FindBar
              {...finding}
              finder={finder}
              version={version}
              onClose={() => {
                finder.close()
                setFinding(null)
                editor.current?.focus()
              }}
            />
          )}
        </div>
        <ImportsPanel
          open={importsOpen}
          imports={outline.imports}
          onToggle={() => run('toggleImports')}
        />
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {settingsOpen && (
        <SettingsDialog
          outline={outline}
          onSettings={(next) => {
            // At once, so that a second change starts from this one.
            setOutline((old) => ({ ...old, settings: next }))
            editor.current?.setSettings(next)
          }}
          onClose={() => {
            setSettingsOpen(false)
            editor.current?.focus()
          }}
        />
      )}
      {question && (
        <TextDialog
          {...question}
          onClose={() => {
            setQuestion(null)
            editor.current?.focus()
          }}
        />
      )}
      {linkDialog && (
        <LinkDialog
          {...linkDialog}
          onSubmit={(href, text) => formatted()?.setLink(href, text) ?? false}
          onRemove={() => formatted()?.removeLink()}
          onClose={() => {
            setLinkDialog(null)
            editor.current?.focus()
          }}
        />
      )}
    </div>
  )
}
