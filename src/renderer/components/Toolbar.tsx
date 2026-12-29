import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  FileInput,
  FilePlus,
  FolderOpen,
  Image,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  Minus,
  MoveHorizontal,
  Quote,
  Redo2,
  Save,
  Search,
  Settings,
  SquareCode,
  Strikethrough,
  Table,
  TableOfContents,
  Trash2,
  Underline,
  Undo2,
  WrapText,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { AppCommand } from '../../shared/api'
import type { Messages } from '../../shared/i18n'
import type { Alignment, FormatAction, FormatState } from '../editor/types'
import { t } from '../i18n'
import { AddColumn, AddRow, DeleteColumn, DeleteRow } from './table-icons'

interface Props {
  /** null while the source is shown. */
  format: FormatState | null
  sourceMode: boolean
  onNew(): void
  onOpen(): void
  onCommand(command: AppCommand): void
  onFormat(action: FormatAction): void
  onAlign(alignment: Alignment): void
  onTableFits(fits: boolean): void
  onHeading(level: number): void
  onLink(): void
  onImage(): void
  onToc(): void
  onImport(): void
}

interface ToolProps {
  icon: LucideIcon
  label: string
  shortcut?: string
  active?: boolean
  disabled?: boolean
  /** Show the label next to the icon. */
  wide?: boolean
  onClick(): void
}

function Tool({ icon: Icon, label, shortcut, active, disabled, wide, onClick }: ToolProps) {
  return (
    <button
      type="button"
      className={wide ? 'tool wide' : 'tool'}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keep the cursor and selection in the document.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Icon size={18} strokeWidth={1.9} aria-hidden />
      {wide && <span>{label}</span>}
    </button>
  )
}

const Group = ({ children }: { children: ReactNode }) => <div className="group">{children}</div>

const TABLE_ACTIONS: { action: FormatAction & keyof Messages; icon: LucideIcon }[][] = [
  [
    { action: 'addRow', icon: AddRow },
    { action: 'addColumn', icon: AddColumn },
  ],
  [
    { action: 'deleteRow', icon: DeleteRow },
    { action: 'deleteColumn', icon: DeleteColumn },
    { action: 'deleteTable', icon: Trash2 },
  ],
]

const ALIGNMENTS: { alignment: Alignment; icon: LucideIcon; label: keyof Messages }[] = [
  { alignment: 'left', icon: AlignLeft, label: 'alignLeft' },
  { alignment: 'center', icon: AlignCenter, label: 'alignCenter' },
  { alignment: 'right', icon: AlignRight, label: 'alignRight' },
]

export function Toolbar(props: Props) {
  const { format, sourceMode, onCommand, onFormat, onHeading } = props
  const off = !format

  return (
    <header className="bars">
      <div className="toolbar" role="toolbar">
        <Group>
          <Tool icon={FilePlus} label={t('new')} shortcut="Ctrl+T" onClick={props.onNew} />
          <Tool icon={FolderOpen} label={t('open')} shortcut="Ctrl+O" onClick={props.onOpen} />
          <Tool icon={Save} label={t('save')} shortcut="Ctrl+S" onClick={() => onCommand('save')} />
        </Group>
        <Group>
          <Tool icon={Undo2} label={t('undo')} shortcut="Ctrl+Z" onClick={() => onCommand('undo')} />
          <Tool icon={Redo2} label={t('redo')} shortcut="Ctrl+Y" onClick={() => onCommand('redo')} />
        </Group>
        <Group>
          <select
            className="text-style"
            aria-label={t('textStyle')}
            title={t('textStyle')}
            disabled={off}
            value={format?.headingLevel ?? 0}
            onChange={(event) => onHeading(Number(event.target.value))}
          >
            <option value={0}>{t('normal')}</option>
            {[1, 2, 3, 4, 5, 6].map((level) => (
              <option key={level} value={level}>
                {t('heading', { level })}
              </option>
            ))}
          </select>
        </Group>
        <Group>
          <Tool icon={Bold} label={t('bold')} shortcut="Ctrl+B" active={format?.strong} disabled={off} onClick={() => onFormat('strong')} />
          <Tool icon={Italic} label={t('italic')} shortcut="Ctrl+I" active={format?.emphasis} disabled={off} onClick={() => onFormat('emphasis')} />
          <Tool icon={Underline} label={t('underline')} shortcut="Ctrl+U" active={format?.underline} disabled={off} onClick={() => onFormat('underline')} />
          <Tool icon={Strikethrough} label={t('strikethrough')} active={format?.strikethrough} disabled={off} onClick={() => onFormat('strikethrough')} />
          <Tool icon={Code} label={t('inlineCode')} active={format?.inlineCode} disabled={off} onClick={() => onFormat('inlineCode')} />
        </Group>
        <Group>
          <Tool icon={List} label={t('bulletList')} active={format?.list === 'bullet'} disabled={off} onClick={() => onFormat('bullet')} />
          <Tool icon={ListOrdered} label={t('orderedList')} active={format?.list === 'ordered'} disabled={off} onClick={() => onFormat('ordered')} />
          <Tool icon={ListChecks} label={t('taskList')} active={format?.list === 'task'} disabled={off} onClick={() => onFormat('task')} />
          <Tool icon={Quote} label={t('quote')} active={format?.blockquote} disabled={off} onClick={() => onFormat('blockquote')} />
          <Tool icon={SquareCode} label={t('codeBlock')} active={format?.codeBlock} disabled={off} onClick={() => onFormat('codeBlock')} />
        </Group>
        <Group>
          <Tool icon={Link} label={t('link')} shortcut="Ctrl+K" active={Boolean(format?.link)} disabled={off} onClick={props.onLink} />
          <Tool icon={Image} label={t('image')} onClick={props.onImage} />
          <Tool icon={Table} label={t('table')} disabled={off || format.inTable} onClick={() => onFormat('table')} />
          <Tool icon={Minus} label={t('divider')} disabled={off} onClick={() => onFormat('divider')} />
        </Group>
        <Group>
          <Tool icon={TableOfContents} label={t('toc')} wide onClick={props.onToc} />
          <Tool icon={FileInput} label={t('importChapter')} wide onClick={props.onImport} />
        </Group>
        <div className="view-switch" role="group" title={`${t('viewHint')} (Ctrl+/)`}>
          {([false, true] as const).map((source) => (
            <button
              key={String(source)}
              type="button"
              aria-pressed={sourceMode === source}
              onClick={() => sourceMode !== source && onCommand('toggleSource')}
            >
              {t(source ? 'viewSource' : 'viewDocument')}
            </button>
          ))}
        </div>
        <div className="toolbar-end">
          <Tool icon={Search} label={t('find')} shortcut="Ctrl+F" onClick={() => onCommand('find')} />
          <Tool icon={Settings} label={t('settings')} shortcut="Ctrl+," onClick={() => onCommand('settings')} />
        </div>
      </div>
      {format?.inTable && (
        <div className="toolbar table-tools" role="toolbar" aria-label={t('tableLabel')}>
          <strong>{t('tableLabel')}</strong>
          <Group>
            {ALIGNMENTS.map(({ alignment, icon, label }) => (
              <Tool
                key={alignment}
                icon={icon}
                label={t(label)}
                active={format.alignment === alignment}
                onClick={() => props.onAlign(alignment)}
              />
            ))}
          </Group>
          <Group>
            <Tool
              icon={MoveHorizontal}
              label={t('tableScroll')}
              active={!format.tableFits}
              onClick={() => props.onTableFits(false)}
            />
            <Tool
              icon={WrapText}
              label={t('tableFit')}
              active={format.tableFits}
              onClick={() => props.onTableFits(true)}
            />
          </Group>
          {TABLE_ACTIONS.map((actions, i) => (
            <Group key={i}>
              {actions.map(({ action, icon }) => (
                <Tool
                  key={action}
                  icon={icon}
                  label={t(action)}
                  disabled={action === 'deleteRow' && format.inTableHeader}
                  onClick={() => onFormat(action)}
                />
              ))}
            </Group>
          ))}
        </div>
      )}
    </header>
  )
}
