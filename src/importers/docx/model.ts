import mammoth from 'mammoth'

/** The parts of mammoth's own document model that are used here; it has no types for it. */
export type ModelNode =
  | { type: 'paragraph'; children: ModelNode[]; alignment: string | null }
  | {
      type: 'run'
      children: ModelNode[]
      isBold: boolean
      isItalic: boolean
      isStrikethrough: boolean
      isUnderline: boolean
      isAllCaps: boolean
      verticalAlignment: 'baseline' | 'superscript' | 'subscript'
    }
  | { type: 'text'; value: string }
  | { type: 'tab' }
  | { type: 'break'; breakType: 'line' | 'page' | 'column' }
  | { type: 'hyperlink'; children: ModelNode[]; href?: string; anchor?: string }
  | { type: 'bookmarkStart'; name: string }
  | { type: 'noteReference'; noteType: string; noteId: string }
  | { type: 'table'; children: ModelNode[] }
  | { type: 'tableRow'; children: ModelNode[]; isHeader: boolean }
  | { type: 'tableCell'; children: ModelNode[]; colSpan: number; rowSpan: number }
  | ModelImage
  | { type: 'other'; children?: ModelNode[] }

export interface ModelImage {
  type: 'image'
  altText?: string
  contentType: string
  readAsBuffer(): Promise<Uint8Array>
}

export interface ModelDocument {
  children: ModelNode[]
  notes: { resolve(reference: { noteType: string; noteId: string }): { body: ModelNode[] } | undefined }
}

/** Read a .docx with mammoth, stopping before it would become HTML. */
export async function readModel(data: Uint8Array): Promise<ModelDocument> {
  let model: ModelDocument | undefined
  await mammoth.convertToHtml(
    { buffer: Buffer.from(data) },
    {
      transformDocument: (document) => {
        model = document as ModelDocument
        return { ...document, children: [] }
      },
    },
  )
  if (!model) throw new Error('mammoth')
  return model
}
