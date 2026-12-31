# MoMark

A simple WYSIWYG Markdown editor (GFM + CommonMark) for Windows and Linux, with documents made of chapters
and a table of contents that updates itself. Italian by default, or English (Visualizza → Lingua / Language).

It is written in [Blood](https://blood-lang.org). Up to version 0.2 it was made with Electron: that one is in
[`legacy/`](legacy), and is not developed any more.

## Chapters and contents

Two additions to standard Markdown, each on its own line:

```markdown
[toc]

!include [Chapter 1](chapters/one.md)
```

The page shows the chapters in place, where they can also be written in; the file keeps only the reference.
Chapters can include other files. **File → Export as single file** writes one standard Markdown file with
everything filled in. The menu of a title, on the page or in the contents, does the opposite: it moves the title
with all that is under it to a new file, imported in its place.

The panel beside the document lists the same headings as `[toc]` (Ctrl+Shift+L). A second one, on the right
(Ctrl+Shift+D), has the tree of the imported documents. From the menu of a heading it can be left out of the
contents, or without a number, or be where the appendices start: from there the numbers are A, A.1, A.2, B… This
writes a comment above it; other tools understand the first too:

```markdown
<!-- omit from toc -->
<!-- momark: no number -->
## Private notes

<!-- momark: appendix -->
## Tables of the measures
```

The settings of the document (Ctrl+,) are in its front matter, only if they differ from the defaults:

```yaml
momark:
  font: Georgia
  justify: true
  toc-depth: 3
  toc-self: true
  toc-images: true
  heading-numbering: 1.2.3
  heading-numbering-from: 2
  heading-case-1: upper
  spellcheck-ignore: [Bevilacqua]
```

Those of the document that is opened are for its chapters too, whatever they say. Numbers and capital letters of the
headings (`upper`, `lower`, `sentence`, `title`, for each level) are only shown, and written by the export.

`examples/prova.md` shows most features, and [`demo`](demo) makes a film of them.

## Everyday use

- Ctrl+Space opens the command bar: all commands, found by some letters of their name, in Italian or English.
- Ctrl+P goes to a document, a chapter or a title in the same way.
- Alt+Z is zen: only the document, to read. Ctrl+E shows the Markdown source.
- Documents with a file save themselves a minute after a change, unless another program wrote in it. Text without
  a file is kept, and comes back at the next start with the open tabs.
- Spelling, in Italian and in English (American and British): wrong words have a red line under them, and the menu of
  the right button has suggestions. The language is that of each paragraph; two or more words together of the other
  one are left alone. A word can be ignored in the document, which writes it in the front matter, or go in the
  dictionary of the person, `dictionary.txt`, for all documents. Visualizza → Ortografia turns it off.
- MoMark's own files are where each system wants them, and never in the home folder itself:

  | | Settings (`settings.json`) | Dictionary (`dictionary.txt`) | Open tabs, drafts (`session.json`) |
  | --- | --- | --- | --- |
  | Linux | `~/.config/momark` | `~/.local/share/momark` | `~/.local/state/momark` |
  | Windows | `%APPDATA%\MoMark` | `%APPDATA%\MoMark` | `%LOCALAPPDATA%\MoMark` |

  **Open the settings folder**, in the command bar (Ctrl+Space), shows the first. On Linux the `XDG_…_HOME` variables come first. Those of the versions before are moved there the first time.
- A double click on a picture opens it, for arrows, circles, highlights, words and to crop it. The picture is never
  changed: what is drawn is in an SVG next to it, with all of the picture inside, and can be changed later.
- A picture is resized from its corner, which writes `<img … width="300">`: Markdown has no sizes.
- Formulas of TeX, as on GitHub: `$x^2$` in the text (Ctrl+M), and between lines with `$$`, or in a block of code
  whose language is `math`, on their own (Ctrl+Shift+M). The source shows while the cursor is in one.
- Diagrams: a block of code whose language is `mermaid`. All those of [Mermaid](https://mermaid.js.org), which is in the
  program; some to start from are in the command bar (Ctrl+Space). `examples/novita.md` has many.
- A click on a formula or a diagram opens its source above it, and it changes while one writes. Ctrl+A takes all the
  source (twice, all the document); Esc or a click outside close it. **Show**, in the menu of the right button, opens a
  formula, a diagram or a picture on a sheet over the page, to be moved with the mouse and seen larger (the wheel;
  Ctrl+0 for all of it). A double click on a picture opens one to draw on it.
- Notes, underline (`<ins>`), callouts as on GitHub (`> [!NOTE]`), and tables that scroll sideways or wrap
  (`<!-- momark: fit table -->`).
- A Word document (`.docx`) that is opened becomes a Markdown copy, with its pictures in `images/`.
- Ctrl+ò (Ctrl+` on other keyboards) opens a terminal in the folder of the document.

## Development

```sh
./build.sh          # the program: out/momark
./build.sh dev      # the same, faster to build and slower to run
./build.sh check    # all tests; none opens a window
```

It needs Blood 0.0.28, a later version may not build this without changes, and Node 26 for the tests.

- **Linux** x86_64: `clang` 19 or later, `curl`, `unzip`, and `zenity` for the file dialogs. The first time,
  `setup.sh` downloads the renderer into `.tools`.
- **Windows**: LLVM, and the C++ tools of Visual Studio with the Windows SDK; the commands run in Git Bash. The
  installer is made with Inno Setup: `iscc /DVersion=0.3.0 installer\momark.iss`.

### Newer libraries

`tools/update.sh latest` takes again what comes from other projects: the icons of Lucide, hyphenation, and of KaTeX
the signs, macros, measures and fonts, with the sizes that it gives to the formulas in `testdata/math.txt`. The tests
then compare them with ours: the layout in `src/math` is written by hand, and a difference says what changed there.
Mermaid is taken whole, and so are the dictionaries: English from [SCOWL](http://wordlist.aspell.net), Italian from
LibreOffice, which is under the GPL 3 and so stays a file next to the program, with its licence. QuickJS is a release of its own: `quickjs-amalgam.zip`, unpacked in `vendor/mermaid`.

### Release a version

Write it in `package.blood`, commit, and push a tag with the same number: `git tag v0.3.0 && git push origin main v0.3.0`.
GitHub then runs the tests on Linux and Windows, makes the installer, tries it over the version before, and
publishes it (`.github/workflows/release.yml`). Actions → Release → Run workflow does all but the last.

The installer is not signed: Windows says "Unknown publisher", then More info → Run anyway.

### How it works

The text of the file *is* the document. After every change it is read again into blocks and pieces that
know their place in it (`core/`), and laid out (`page/`); the cursor, the undo history and both views work
on that one text. So what is not edited is never rewritten: `__bold__` and `Title\n===` stay as they are.

The editor always works on the text of one file, `Editor.text`: that of the document, or of the chapter the
cursor is in (`Editor.go_in`). `App.spread` takes each change to the other tabs with the same file. Saving a
document also saves the chapters that were changed.

| Folder | |
| --- | --- |
| `src/core` | Reading Markdown, chapters, contents, numbers, settings, export, justified lines |
| `src/page` | Where everything goes, the cursor, and what each edit does |
| `src/app` | Window, tabs, menus, dialogs, files, terminal; `script.blood` plays the tests |
| `src/math` | Formulas: reading TeX, and where each letter goes, by the rules of [KaTeX](https://katex.org) |
| `src/spell` | The spell checker, for dictionaries of [Hunspell](https://hunspell.github.io) (`assets/dictionaries`) |
| `src/docx` | Word documents, read from their XML |
| `src/generated` | Icons, words of the interface, hyphenation and old symbol fonts, by `tools/generate.mjs`; `tools/update.sh` takes newer ones |
| `tests/app.mjs` | Keys and clicks on the running program |
| `testdata/docx` | Word files with what the Electron version makes of them (`tools/docx-samples.mjs`) |
| `src/diagram` | Diagrams: the SVG that Mermaid makes, drawn by the window |
| `vendor/mermaid` | Mermaid itself, in [QuickJS](https://github.com/quickjs-ng/quickjs): no files, no network, little time |
| `vendor/desktop` | Blood's own package for dialogs and copied files, repaired for Windows |
| `installer` | The one for Windows, and how it is tried |
| `demo` | The film that shows the editor, and what makes it |
| `legacy` | The version before, with Electron |

## What is missing

- Dropping pictures or files from other programs on the window: Blood's windows do not pass them on. Paste them,
  or use the menu.
- Spelling in the source view, and in other languages.
- Screen readers see little of the page, and on Linux with Wayland there is no composed input
  (accents typed with dead keys may not work).
- On Linux each start opens a window of its own, as Ctrl+N does everywhere: they do not know about each other's tabs.
- A note with several paragraphs is edited in the list of the notes, not in the dialog.
- Long lines of code wrap instead of scrolling.
