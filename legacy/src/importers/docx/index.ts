import type { Heading } from 'mdast'
import { DEFAULT_SETTINGS } from '../../core/settings'
import type { Importer } from '../types'
import { BlockBuilder } from './blocks'
import { chooseNumbering } from './headings'
import { readModel } from './model'
import { preparePackage } from './package'

/** Word documents. Mammoth reads them; this turns what it finds into Markdown. */
export const docxImporter: Importer = {
  async convert(data) {
    const prepared = await preparePackage(data)
    const builder = new BlockBuilder(await readModel(prepared.data), prepared.extras)
    const children = await builder.build()
    nestUnderTitle(builder.headings.map(({ node }) => node))

    const chosen = chooseNumbering(builder.headings)
    if (chosen && !chosen.exact) builder.notes.set('numbering', 1)
    const deepest = Math.max(0, ...builder.headings.map(({ node }) => node.depth))
    const { font, isJustified, contentsDepth } = prepared.extras
    return {
      tree: { type: 'root', children },
      images: builder.images,
      settings: {
        font,
        justify: isJustified,
        numbering: chosen?.numbering ?? null,
        toc: {
          ...DEFAULT_SETTINGS.toc,
          ...(contentsDepth && contentsDepth < deepest && { maxDepth: contentsDepth }),
        },
      },
      notes: [...builder.notes].map(([kind, count]) => ({ kind, count })),
    }
  },
}

/** Word keeps the title apart from the headings; here it is the only heading 1. */
function nestUnderTitle(headings: Heading[]) {
  if (!headings.some(({ depth }) => (depth as number) === 0)) return
  for (const heading of headings) heading.depth = Math.min(heading.depth + 1, 6) as Heading['depth']
}
