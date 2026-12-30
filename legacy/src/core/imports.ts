/** An imported document, and what it imports in turn. */
export interface ImportNode {
  label: string
  /** Address as written, and the file it is relative to. */
  url: string
  from: string | null
  /** Why its content cannot be shown. */
  problem: ImportProblem | null
  children: ImportNode[]
}

export type ImportProblem = 'missing' | 'loop'
