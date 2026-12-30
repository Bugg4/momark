import type { EditorView } from '@milkdown/kit/prose/view'

/**
 * Redrawing puts the cursor where the editor last knew it was. An arrow key may
 * have just moved it: call this first, to let the editor notice.
 */
export const flushSelection = (view: EditorView) =>
  (view as unknown as { domObserver: { flush(): void } }).domObserver.flush()
