import type { AlignType, PhrasingContent, Table, TableCell } from 'mdast'
import { toString } from 'mdast-util-to-string'
import type { ModelNode } from './model'

type Cell = Extract<ModelNode, { type: 'tableCell' }>
type Row = Extract<ModelNode, { type: 'tableRow' }>

export interface CellContent {
  children: PhrasingContent[]
  align: AlignType
}

export const rowsOf = (table: ModelNode & { type: 'table' }): Row[] =>
  table.children.filter((node): node is Row => node.type === 'tableRow')
export const cellsOf = (row: Row): Cell[] => row.children.filter((node): node is Cell => node.type === 'tableCell')

/** Markdown has no merged cells: the text goes in the first one, the others are empty. */
export function buildTable(
  table: ModelNode & { type: 'table' },
  read: (cell: Cell, isHeader: boolean) => CellContent,
  onMerged: () => void,
): Table {
  const grid: (CellContent | undefined)[][] = []
  rowsOf(table).forEach((row, y) => {
    grid[y] ??= []
    let x = 0
    for (const cell of cellsOf(row)) {
      while (grid[y]![x]) x++
      const { colSpan = 1, rowSpan = 1 } = cell
      if (colSpan > 1 || rowSpan > 1) onMerged()
      for (let dy = 0; dy < rowSpan; dy++) {
        grid[y + dy] ??= []
        for (let dx = 0; dx < colSpan; dx++) {
          grid[y + dy]![x + dx] = dx || dy ? { children: [], align: null } : read(cell, y === 0)
        }
      }
      x += colSpan
    }
  })
  // Columns that only merged cells reached into.
  const columns = Array.from({ length: Math.max(...grid.map((row) => row.length)) }, (_, x) => x).filter((x) =>
    grid.some((row) => row[x]?.children.length),
  )
  const align = columns.map((x) => mainAlignment(grid.map((row) => row[x])))
  // Markdown always has a header: an empty one is better than a wrong one.
  if (!isHeaderLike(grid[0]!, rowsOf(table)[0]!.isHeader)) grid.unshift([])
  return {
    type: 'table',
    align,
    children: grid.map((row) => ({
      type: 'tableRow',
      children: columns.map((x): TableCell => ({
        type: 'tableCell',
        children: row[x]?.children ?? [],
      })),
    })),
  }
}

const isHeaderLike = (cells: (CellContent | undefined)[], isMarked: boolean) =>
  isMarked ||
  cells.every(
    (cell) => !cell || (!cell.children.some(({ type }) => type === 'break') && toString(cell.children).length <= 100),
  )

/** What most cells with text of a column are aligned to. */
function mainAlignment(cells: (CellContent | undefined)[]): AlignType {
  const filled = cells.filter((cell) => cell?.children.length)
  for (const side of ['center', 'right'] as const) {
    if (filled.filter((cell) => cell!.align === side).length > filled.length / 2) return side
  }
  return null
}
