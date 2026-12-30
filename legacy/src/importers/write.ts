import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import { writeSettings } from '../core/settings'
import { STRINGIFY_OPTIONS } from '../core/style'
import type { ImportedDocument } from './types'

/** The text of an imported document, given the address of each picture. */
export function writeDocument({ tree, settings }: ImportedDocument, addressOf: (image: string) => string): string {
  visit(tree, 'image', (node) => {
    node.url = addressOf(node.url)
  })
  const body = unified().use(remarkGfm).use(remarkStringify, STRINGIFY_OPTIONS).stringify(tree)
  return writeSettings('', settings) + body
}
