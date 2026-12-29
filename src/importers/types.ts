import type { Root } from 'mdast'
import type { DocumentSettings } from '../core/settings'

/**
 * Turns files of another format into documents. To support a new format, write
 * one of these and list it in index.ts: saving, pictures, settings and messages
 * are taken care of.
 */
export interface Importer {
  convert(data: Uint8Array): Promise<ImportedDocument>
}

export interface ImportedDocument {
  /** Pictures have the `name` of an entry of `images` as their address. */
  tree: Root
  settings: DocumentSettings
  images: ImportedImage[]
  /** What could not be kept, for the user to check. */
  notes: ImportNote[]
}

export interface ImportedImage {
  name: string
  extension: string
  data: Uint8Array
}

export type ImportNoteKind =
  | 'guessedHeadings'
  | 'mergedCells'
  | 'diagrams'
  | 'charts'
  | 'equations'
  | 'pictureFormat'
  | 'underline'
  | 'numbering'

export interface ImportNote {
  kind: ImportNoteKind
  count: number
}
