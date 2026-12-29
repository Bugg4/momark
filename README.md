# MoMark

A simple WYSIWYG Markdown editor for Windows (GFM + CommonMark), with documents
made of chapters and a table of contents that updates itself. Italian by default, or English
(Visualizza → Lingua / Language).

## Chapters and contents

Two additions to standard Markdown, each on its own line:

```markdown
[toc]

!include [Chapter 1](chapters/one.md)
```

The document view shows the chapters' content in place, read-only; the file keeps
only the reference. Chapters can include other files. **File → Export as single
file** writes one standard Markdown file with everything filled in.

The panel beside the document lists the same headings as `[toc]`, in both views
(Ctrl+Shift+L shows or hides it). Its options — deepest level, the contents
itself, image labels — apply to the panel, to `[toc]` and to the export. They are
preferences of the program, not stored in the document.

Right-click a heading to leave it out. This writes a comment above it, which other
tools such as Markdown All in One also understand:

```markdown
<!-- omit from toc -->
## Private notes
```

The Markdown characters that formatting hides (`#`, `**`, a link's address…) show up
muted while the cursor is there, without moving the text (`editor/ghosts.ts`).

`examples/prova.md` shows every feature.

Drag a picture's corner to resize it. Markdown has no sizes, so it is then written
as `<img src="…" alt="…" width="300">`, which GitHub and others show correctly.

Each document has a tab, and clicking an imported chapter opens it in one, with the
keys of Google Chrome: Ctrl+T, Ctrl+W, Ctrl+Shift+T, Ctrl+Tab, Ctrl+1…9, Ctrl+Page
Up/Down (with Shift to move the tab), Ctrl+N for a window. The main process owns the
list of tabs (`main/windows.ts`); the page keeps one `DocumentView` alive for each.

## Development

Needs Node 26+ and pnpm.

| Command | |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm dev` | Run with live reload, on `examples/prova.md` |
| `pnpm start` | Build and run, on `examples/prova.md` |
| `pnpm test` | Unit tests |
| `pnpm test:e2e` | Build, then test the real app (no windows shown) |
| `pnpm dist:win` | Windows installer, in `release/` (needs Wine on Linux) |

If Electron's binary is missing, run `node node_modules/electron/install.js`.

## Layout

| Folder | |
| --- | --- |
| `src/core` | Pure Markdown logic: includes, export, paths. No Electron, no DOM |
| `src/main` | Electron main process: windows, files, dialogs, menu |
| `src/preload` | The only bridge between the two sides |
| `src/shared` | API types and translations |
| `src/renderer` | React interface; `editor/` has the Milkdown and CodeMirror editors |
| `tests` | `unit` (Vitest) and `e2e` (Playwright) |

To move to Tauri, reimplement `MomarkApi` (`src/shared/api.ts`); the renderer and
core stay as they are.

## Check on a real Windows PC before releasing

1. The installer runs ("Unknown publisher" → More info → Run anyway) and the app starts.
2. Double-clicking a `.md` file opens it, also while MoMark is already open.
3. Open, save, import a chapter, insert an image, paste a screenshot.
4. Accented letters, right-click spelling suggestions, 125–150% display scaling.
5. Closing with unsaved changes asks first.
