import { createLucideIcon } from 'lucide-react'

/**
 * Lucide has icons to add rows and columns, but none to delete them. These four
 * are drawn in its style, to look like a set: rows or columns, then a plus or a
 * cross where the change happens.
 */
const ROWS = { rect: { x: '3', y: '3', width: '18', height: '10', rx: '1' }, line: 'M3 8h18' }
const COLUMNS = { rect: { x: '3', y: '3', width: '10', height: '18', rx: '1' }, line: 'M8 3v18' }

const icon = (name: string, { rect, line }: typeof ROWS, ...sign: string[]) =>
  createLucideIcon(name, [
    ['rect', { ...rect, key: 'cells' }],
    ...[line, ...sign].map((d): ['path', { d: string; key: string }] => ['path', { d, key: d }]),
  ])

export const AddRow = icon('add-row', ROWS, 'M9 19h6', 'M12 16v6')
export const DeleteRow = icon('delete-row', ROWS, 'm9.75 16.75 4.5 4.5', 'm14.25 16.75-4.5 4.5')
export const AddColumn = icon('add-column', COLUMNS, 'M16 12h6', 'M19 9v6')
export const DeleteColumn = icon('delete-column', COLUMNS, 'm16.75 9.75 4.5 4.5', 'm21.25 9.75-4.5 4.5')
