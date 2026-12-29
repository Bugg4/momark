import { parserCtx, schemaCtx } from '@milkdown/kit/core'
import type { Ctx } from '@milkdown/kit/ctx'
import { DOMSerializer } from '@milkdown/kit/prose/model'
import { splitFrontMatter } from '../../core/frontmatter'
import type { ImportNode, ImportProblem } from '../../core/imports'
import { isExternal, pathKey, resolveFrom } from '../../core/paths'
import { ASSET_SCHEME } from '../../shared/api'
import { t } from '../i18n'

/** Address the page can load a picture from, or null if it must not. */
export function imageAddress(src: string, fromFile: string | null): string | null {
  if (/^(https:|data:image\/)/i.test(src)) return src
  if (isExternal(src)) return null
  const path = resolveFrom(fromFile, src)
  return path && `${ASSET_SCHEME}://local/${encodeURIComponent(path)}`
}

export function message(text: string, kind: 'info' | 'error'): HTMLElement {
  const element = document.createElement('p')
  element.className = `chapter-message ${kind}`
  element.textContent = text
  return element
}

/** Open the imported file that an element belongs to, which may be inside another one. */
export function openChapterAt(element: Element) {
  const chapter = element.closest<HTMLElement>('[data-include]')
  if (chapter) window.momark.openLink(chapter.dataset.include!, chapter.dataset.from || null)
}

/** Says that a file cannot be shown, and why, for the tree of the imports. */
function problemMessage(problem: ImportProblem, url: string): HTMLElement {
  const element = message(t(problem === 'loop' ? 'chapterLoop' : 'chapterMissing', { url }), 'error')
  element.dataset.problem = problem
  return element
}

/** The tree of the documents imported in a rendered document. */
export function readImports(root: Element): ImportNode[] {
  const top: ImportNode[] = []
  const nodes = new Map<Element, ImportNode>()
  for (const element of root.querySelectorAll<HTMLElement>('[data-include]:not(.chapter-notes *)')) {
    const { label = '', include = '', from } = element.dataset
    const content = element.querySelector<HTMLElement>(':scope > .chapter-body') ?? element
    const problem = content.querySelector<HTMLElement>(':scope > [data-problem]')?.dataset.problem
    const node: ImportNode = {
      label,
      url: include,
      from: from || null,
      problem: (problem as ImportProblem | undefined) ?? null,
      children: [],
    }
    nodes.set(element, node)
    const parent = nodes.get(element.parentElement!.closest('[data-include]')!)
    ;(parent?.children ?? top).push(node)
  }
  return top
}

/** Files a rendered chapter was made from, to know when to render it again. */
export type Sources = Map<string, string | null>

/** Render an included file, and whatever it includes in turn, as read-only DOM. */
export async function renderChapter(
  ctx: Ctx,
  url: string,
  fromFile: string | null,
  sources: Sources,
  chain: string[] = fromFile ? [pathKey(fromFile)] : [],
): Promise<Node> {
  const path = resolveFrom(fromFile, url)
  if (path && chain.includes(pathKey(path))) return problemMessage('loop', url)
  const text = path && (await window.momark.readChapter(path))
  if (path) sources.set(path, text)
  if (!path || text === null) return problemMessage('missing', url)

  const { body } = splitFrontMatter(text)
  if (!body.trim()) return message(t('chapterEmpty'), 'info')
  let content: DocumentFragment
  try {
    const doc = ctx.get(parserCtx)(body)
    content = DOMSerializer.fromSchema(ctx.get(schemaCtx)).serializeFragment(doc.content) as DocumentFragment
  } catch {
    const source = document.createElement('pre')
    source.textContent = body
    return source
  }

  for (const toc of content.querySelectorAll('nav[data-toc]')) toc.remove()
  for (const image of content.querySelectorAll<HTMLImageElement>('img[data-src]')) {
    const address = imageAddress(image.dataset.src!, path)
    if (address) image.src = address
  }
  // What links and imports are relative to.
  for (const element of content.querySelectorAll<HTMLElement>('a, div[data-include]')) {
    element.dataset.from = path
  }
  await Promise.all(
    [...content.querySelectorAll<HTMLElement>('div[data-include]')].map(async (nested) =>
      nested.replaceChildren(
        await renderChapter(ctx, nested.dataset.include!, path, sources, [...chain, pathKey(path)]),
      ),
    ),
  )
  return content
}
