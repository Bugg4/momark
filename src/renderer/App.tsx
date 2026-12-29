import { useCallback, useEffect, useRef, useState } from 'react'
import { pathKey, resolveFrom } from '../core/paths'
import type { AppCommand, OpenedDocument, SaveMode } from '../shared/api'
import { ImageLabelDialog } from './components/ImageLabelDialog'
import { LinkDialog } from './components/LinkDialog'
import { TocPanel } from './components/TocPanel'
import { Toolbar } from './components/Toolbar'
import { FormattedEditor } from './editor/formatted'
import { SourceEditor } from './editor/source'
import type { DocumentEditor, EditorHost, FormatState, MenuItem, OutlineEntry } from './editor/types'
import { t } from './i18n'
import { changeSettings, getSettings, useSettings } from './settings'

const { momark } = window

/** Keep the old value if nothing changed, so that nothing is drawn again. */
const unlessSame =
  <T,>(next: T) =>
  (old: T) =>
    JSON.stringify(old) === JSON.stringify(next) ? old : next

export function App() {
  const container = useRef<HTMLDivElement>(null)
  const editor = useRef<DocumentEditor | null>(null)
  const path = useRef<string | null>(null)
  /** Text as it is on disk. */
  const savedText = useRef('')
  /** The text the editor started from is not saved, e.g. edits made before switching view. */
  const startedDirty = useRef(false)
  const dirty = useRef(false)
  const busy = useRef(false)

  const [sourceMode, setSourceMode] = useState(false)
  const [format, setFormat] = useState<FormatState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [linkDialog, setLinkDialog] = useState<{ href: string; text: string; existing: boolean } | null>(null)

  const [imageLabel, setImageLabel] = useState<{ label: string; onSubmit(label: string): void } | null>(null)
  const [outline, setOutline] = useState<OutlineEntry[]>([])
  const settings = useSettings()

  useEffect(() => editor.current?.refreshOutline(), [settings.toc])

  const updateDirty = useCallback(() => {
    const now = startedDirty.current || (editor.current?.isChanged() ?? false)
    if (now === dirty.current) return
    dirty.current = now
    momark.setDirty(now)
  }, [])

  /** Put `text` in a new editor. Falls back to source if it cannot be shown formatted. */
  const show = useCallback(
    async (text: string, source: boolean) => {
      const host: EditorHost = {
        getPath: () => path.current,
        onChange: updateDirty,
        onFormat: (next) => setFormat(unlessSame<FormatState | null>(next)),
        onPasteImage: (file) => void commands.current.pasteImage(file),
        getTocOptions: () => getSettings().toc,
        onOutline: (entries) => setOutline(unlessSame(entries)),
        onEditImageLabel: (label, onSubmit) => setImageLabel({ label, onSubmit }),
      }
      editor.current?.destroy()
      editor.current = null
      const parent = container.current!
      parent.replaceChildren()
      setFormat(null)
      startedDirty.current = text !== savedText.current
      if (!source) {
        try {
          editor.current = await FormattedEditor.create(parent, text, host)
        } catch (error) {
          console.error(error)
          setNotice(t('sourceOnly'))
        }
      }
      editor.current ??= new SourceEditor(parent, text, host)
      setSourceMode(editor.current instanceof SourceEditor)
      parent.scrollTop = 0
      updateDirty()
      editor.current.focus()
    },
    [updateDirty],
  )

  const open = useCallback(
    async (document: OpenedDocument, source: boolean) => {
      path.current = document.path
      savedText.current = document.text
      await show(document.text, source)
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
    const result = await momark.save(text, mode)
    if (!result.saved) return false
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

  /** Relative paths need a folder to be relative to. */
  const ensureSaved = async () => path.current !== null || (await save('saveFirst'))

  const toggleSource = () =>
    exclusive(async () => {
      if (editor.current) await show(editor.current.getText(), !(editor.current instanceof SourceEditor))
    })

  const importChapters = () =>
    exclusive(async () => {
      if (!(await ensureSaved())) return
      const files = await momark.pickChapters()
      const self = pathKey(path.current!)
      const others = files.filter(({ url }) => pathKey(resolveFrom(path.current, url) ?? '') !== self)
      if (others.length < files.length) setNotice(t('importSelf'))
      if (others.length) editor.current?.insertIncludes(others)
    })

  const insertImage = () =>
    exclusive(async () => {
      if (!(await ensureSaved())) return
      const file = await momark.pickImage()
      if (file) editor.current?.insertImage(file)
    })

  const pasteImage = (file: File) =>
    exclusive(async () => {
      if (!(await ensureSaved())) return
      const saved = await momark.savePastedImage(new Uint8Array(await file.arrayBuffer()), file.type)
      if (saved) editor.current?.insertImage(saved)
    })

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
      case 'saveAndClose':
        return void exclusive(async () => {
          if (await save()) momark.closeWindow()
        })
      case 'export':
        return void exclusive(async () => {
          if (await ensureSaved()) await momark.exportSingleFile(editor.current!.getText(), getSettings().toc)
        })
      case 'toggleSource':
        return void toggleSource()
      case 'togglePanel':
        return changeSettings({ panelOpen: !getSettings().panelOpen })
      case 'undo':
        return editor.current?.undo()
      case 'redo':
        return editor.current?.redo()
    }
  }

  // Listeners are registered once but must always reach the latest functions.
  const commands = useRef({ run, pasteImage, editLink })
  commands.current = { run, pasteImage, editLink }

  useEffect(() => {
    void momark.getDocument().then((document) => open(document, false))

    const refresh = async () => editor.current?.refreshChapters()
    // The native menu is shown by the main process, which asks what to add to it.
    let clicked: Element | null = null
    let items: MenuItem[] = []
    const onMouseMenu = ({ target }: MouseEvent) => void (clicked = target instanceof Element ? target : null)
    const offMenu = momark.onContextMenu(() => {
      const entry = clicked?.closest<HTMLElement>('[data-toc-entry]')?.dataset.tocEntry
      if (!clicked || !editor.current) items = []
      else items = entry ? editor.current.menuForEntry(Number(entry)) : editor.current.menuFor(clicked)
      momark.showContextMenu(items.map((item) => item.label))
    })
    const offMenuChoice = momark.onContextMenuChoice((index) => items[index]?.run())
    const onFocus = async () => {
      if (busy.current) return
      const changed = await momark.reloadIfChanged()
      if (changed && !dirty.current) await open(changed, editor.current instanceof SourceEditor)
      else await refresh()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        commands.current.editLink()
      }
    }
    const offCommand = momark.onCommand((command) => commands.current.run(command))
    const offSaved = momark.onFileSaved(() => void refresh())
    window.addEventListener('contextmenu', onMouseMenu, true)
    window.addEventListener('focus', onFocus)
    window.addEventListener('keydown', onKey)
    return () => {
      offCommand()
      offSaved()
      offMenu()
      offMenuChoice()
      window.removeEventListener('contextmenu', onMouseMenu, true)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(timer)
  }, [notice])

  const formatted = () => (editor.current instanceof FormattedEditor ? editor.current : null)

  return (
    <div className="app">
      <Toolbar
        format={format}
        sourceMode={sourceMode}
        onNew={momark.newDocument}
        onOpen={momark.openDocument}
        onCommand={run}
        onFormat={(action) => formatted()?.apply(action)}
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
          entries={outline}
          options={settings.toc}
          onToggle={() => run('togglePanel')}
          onOptions={(toc) => changeSettings({ toc })}
          onSelect={(index) => editor.current?.reveal(index)}
        />
        <main ref={container} className={sourceMode ? 'page source' : 'page'} />
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {imageLabel && (
        <ImageLabelDialog
          {...imageLabel}
          onClose={() => {
            setImageLabel(null)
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
