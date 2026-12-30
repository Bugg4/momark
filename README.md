# MoMark

A simple WYSIWYG Markdown editor for Windows (GFM + CommonMark), with documents
made of chapters and a table of contents that updates itself. Italian by default, or English
(Visualizza → Lingua / Language).

[`blood/`](blood) has the same editor written again in Blood, as an experiment.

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
itself, image labels — apply to the panel, to `[toc]` and to the export. Right-click a heading to leave it out. This writes a comment above it, which other
tools such as Markdown All in One also understand:

```markdown
<!-- omit from toc -->
## Private notes
```

The Markdown characters that formatting hides (`#`, `**`, a link's address…) show up
muted while the cursor is there, without moving the text (`editor/ghosts.ts`).

`examples/prova.md` shows every feature.

A table that is too wide scrolls sideways. From the table bar it can wrap its text
instead, which writes `<!-- momark: fit table -->` above it.

Drag a picture's corner to resize it. Markdown has no sizes, so it is then written
as `<img src="…" alt="…" width="300">`, which GitHub and others show correctly.

Each document has a tab, and clicking an imported chapter opens it in one, with the
keys of Google Chrome: Ctrl+T, Ctrl+W, Ctrl+Shift+T, Ctrl+Tab, Ctrl+1…9, Ctrl+Page
Up/Down (with Shift to move the tab), Ctrl+N for a window. The main process owns the
list of tabs (`main/windows.ts`); the page keeps one `DocumentView` alive for each.

A second panel, on the right (Ctrl+Shift+D), has the tree of the imported documents.

Headings can be numbered (`1.2.3`, `A.B.C`, `A.b.c`…), across chapters too. The
numbers are only shown; the export writes them (`core/numbering.ts`).

The settings dialog (Ctrl+,) keeps those of the document in its front matter, all
under one key and only if they differ from the defaults (`core/settings.ts`):

```yaml
momark:
  font: Georgia
  justify: true
  toc-depth: 3
  toc-self: true
  toc-images: true
  heading-numbering: 1.2.3
  heading-numbering-from: 2
```

Underline is `<ins>`, as Markdown has none (`<u>` is read too). Notes are added from
the right-click menu or with Ctrl+Alt+F, and number themselves. Those of imported
chapters are numbered and listed with the others, on the page (`editor/notes.ts`) and
in the export; the files keep their own numbers.
Clicking a number goes to its note. Clicking the number of a note, or anywhere on a
chapter's note, goes back to the text, and lights up the word before the number (or the
whole phrase, if it is bold, a link…): Markdown does not say which words a note is about.
Headings and their entries in the panel light each other up too (`editor/flash.ts`).

Justified text does not use the browser's line breaks, which leave wide gaps:
`core/justify.ts` chooses them for the whole paragraph, as TeX does (Knuth–Plass),
with hyphenation in the language of the text (Italian, English, French, German,
Spanish). `editor/justify.ts` applies them without touching the text.

## Everyday use

- Documents with a file save themselves a minute after a change (Settings → General).
  This never asks anything, and never replaces what another program wrote. Text without
  a file is kept in the user's data and comes back at the next start.
- At the next start the tabs open again where they were. The recent documents are in the
  File menu and on empty pages. Both are in `session.json` (`main/session.ts`).
- Ctrl+F finds text in the document and its chapters, ignoring case and accents
  (`editor/find.ts`); the source has CodeMirror's own bar.
- Pictures dropped on the document are copied to `images/` next to it, unless they are
  already in its folder.
- Ctrl+ò (Ctrl+` on other keyboards) opens a terminal under the document, in its folder,
  for command-line tools that work on it. The shell runs in the main process
  (`main/terminal.ts`, with node-pty) and xterm.js draws it. While it is used, unsaved
  text is saved when going there, and files that change are read again at once.

## Other formats

**File → Convert from Word…**, or just opening a `.docx`, writes a Markdown copy with
its pictures in `images/`, and says what to check. [mammoth](https://github.com/mwilliamson/mammoth.js)
reads the file; `src/importers/docx` turns its model into Markdown and adds what mammoth
leaves out: font, heading numbers, picture sizes, diagrams.

To add a format, write an `Importer` (`src/importers/types.ts`) that returns a tree,
settings, pictures and notes, and list it in `src/importers/index.ts`.

A heading can be left without a number, from its right-click menu, which writes
`<!-- momark: no number -->` above it. Cells of a table can have several lines (`<br>`).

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

To release a version, push a tag: `git tag v0.2.0 && git push origin v0.2.0`. GitHub then runs
the tests, builds the installer, tries it on Windows and publishes it with that version
(`.github/workflows/release.yml`).

If Electron's binary is missing, run `node node_modules/electron/install.js`.

## Layout

| Folder | |
| --- | --- |
| `src/core` | Pure Markdown logic: includes, export, paths. No Electron, no DOM |
| `src/importers` | Converters from other formats, one folder each |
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
6. Dragging a photo from the desktop shows where it lands, and copies it to `images`.
7. Ctrl+ò opens a terminal in the document's folder, where commands work.
