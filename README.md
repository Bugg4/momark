# MoMark in Blood

The same editor as the one in [`../src`](../src) (Electron, TypeScript, React), written again from
scratch in [Blood](https://blood-lang.org) 0.0.28, to compare the two. An experiment: the other one is
the one to use.

```sh
./build.sh          # the program: out/momark
./build.sh dev      # the same, faster to build and slower to run
./build.sh check    # all tests; none opens a window
```

It needs Linux x86_64 with `blood`, `clang`, `curl` and `unzip`; the tests of the program also Node, and
the file dialogs `zenity`. The first time, `setup.sh` downloads the renderer into `.tools`.

It keeps its own settings and open tabs, in `~/.config/momark-blood`.

## How it works

The text of the file *is* the document. After every change it is read again into blocks and pieces that
know their place in it (`core/`), and laid out (`page/`); the cursor, the undo history and both views work
on that one text. So what is not edited is never rewritten: `__bold__` and `Title\n===` stay as they
are, where the other version writes a document in its own style once it is edited there.

Chapters can be written in where they are shown; the other version opens them in a tab. The editor always
works on the text of one file, `Editor.text`: that of the document, or of the chapter the cursor is in
(`Editor.go_in`). `App.spread` takes each change to the other tabs with the same file. Saving a document
also saves the chapters that were changed.

| Folder | |
| --- | --- |
| `src/core` | Reading Markdown, chapters, contents, numbers, settings, export, justified lines |
| `src/page` | Where everything goes, the cursor, and what each edit does |
| `src/app` | Window, tabs, menus, dialogs, files, terminal; `script.blood` plays the tests |
| `src/docx` | Word documents, read from their XML |
| `src/generated` | Icons, words of the interface, hyphenation and old symbol fonts, by `tools/generate.mjs` |
| `demo` | The film that shows the editor, and what makes it |
| `tests/app.mjs` | Keys and clicks on the running program |

`testdata/docx` has Word files with what the other version makes of them (`tools/docx-samples.mjs`).

Callouts, as on GitHub (`> [!NOTE]` and the other four), are only in this version: the button of quotes makes
them, and a click on the title changes their kind.

So is drawing on pictures: a double click opens one, for arrows, circles, highlights, words and to crop it. The
picture is never changed. What is drawn is in an SVG file next to it, with the picture inside, which other programs can
show; opened again here, each thing can be moved, changed or taken away, and
the crop too: all of the picture is still in the file. If the picture is changed later, the
SVG takes the new one (`src/core/drawing.blood`).

The menu of a title, on the page or in the contents, moves it with all that is under it to a new file, which is
imported in its place; the notes and the addresses that it needs go with it (`src/page/splitting.blood`).

Ctrl+Space opens the command bar: all commands with their group and keys, found by some of their letters, in
Italian or in English; those that cannot be used now are grey (`src/app/palette.blood`, `src/core/fuzzy.blood`).

Ctrl+P goes to an open document, a chapter, a recent one, one in the same folder, or a title of this one
(`src/app/places.blood`).

Alt+Z is zen: only the document, chapters and all, as if it was one; to read, not to change (`src/app/zen.blood`).

## Compared

| | Electron | Blood |
| --- | --- | --- |
| Program | 319 MB (Windows; installer 110 MB) | 5.6 MB, and 9.3 MB of renderer (Linux) |
| Own code, without tests | 11 200 lines | 11 900 lines |
| Libraries for the hard parts | ProseMirror, remark, CodeMirror, mammoth, xterm | window and drawing, zip, xml, images, terminal |
| Runs on Windows | yes | not tried |

The line counts are close because the libraries differ: here the Markdown reader, the editor and the Word
importer are part of the code.

## What is missing here

- **Windows**: the code for it is there, but was never built nor run. It must be built on Windows, with
  Microsoft's tools.
- Dropping pictures or files from other programs on the window: Blood's windows do not pass them on. Paste them, or use the menu.
- Spell checking.
- Screen readers see little of the page, and on Linux with Wayland there is no composed input
  (accents typed with dead keys may not work).
- One window for each running program: they do not know about each other's tabs.
- A note with several paragraphs is edited in the list of the notes, not in the dialog.
- Long lines of code wrap instead of scrolling.

Blood is very young ("pre-alpha"): a new version may not build this without changes.
