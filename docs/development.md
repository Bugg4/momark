# Development

MoMark is written in [Blood](https://blood-lang.org).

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

The build makes its own copies of Blood's `image`, which with one line changed opens the photos of phones with more than
67 million pixels, and of its window library, `ui`, in `.tools`, and adds to the latter the renderer of `drawing/`
(`tools/ui.sh`). Before the first `./build.sh`, `blood` does not find it.

## Updates

Each release has `momark-update.txt`: the version, and the size and SHA-256 of the installer, signed with an Ed25519 key.
MoMark (`src/app/update.blood`) reads it once a day and trusts only that; on Windows it gets the installer and runs it with
`/reopen`, elsewhere it only says that there is a new version. The key is the secret `UPDATE_KEY` of the repository; its other half
is in `installer/update-key.pub` and in the program. Without the key nobody can update the MoMarks that are installed: keep a copy of it.
`MOMARK_UPDATE_FROM=http://…` takes the files from elsewhere, for tests: they must be signed all the same.

## Newer libraries

`tools/update.sh latest` takes again what comes from other projects: the icons of Lucide, hyphenation, and of KaTeX
the signs, macros, measures and fonts, with the sizes that it gives to the formulas in `testdata/math.txt`. The tests
then compare them with ours: the layout in `src/math` is written by hand, and a difference says what changed there.
Mermaid is taken whole, and so are the dictionaries: English from [SCOWL](http://wordlist.aspell.net), Italian from
LibreOffice, which is under the GPL 3 and so stays a file next to the program, with its licence. QuickJS is a release of its own: `quickjs-amalgam.zip`, unpacked in `vendor/mermaid`.

## Pictures of the README

`tools/screenshots.sh` takes them all again, light and dark, after a change to how the program looks.

## Release a version

Write it in `package.blood`, commit, and push a tag with the same number: `git tag v0.3.0 && git push origin main v0.3.0`.
GitHub then runs the tests on Linux and Windows, makes the installer, tries it over the version before, and
publishes it (`.github/workflows/release.yml`). Actions → Release → Run workflow does all but the last.

The installer is not signed: Windows says "Unknown publisher", then More info → Run anyway.

## How it works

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
| `src/copied` | Text copied from pages, Word and spreadsheets: its HTML becomes Markdown, with the writer of `src/docx` |
| `src/generated` | Icons, words of the interface, hyphenation and old symbol fonts, by `tools/generate.mjs`; `tools/update.sh` takes newer ones |
| `drawing` | Draws the window with the processor where the graphics card cannot: no Vulkan on Linux, or on Windows no Direct3D 12 with shaders of version 6. `soft.h` gives the same picture as the shaders of `ui`, and draws again only what changed. `MOMARK_DRAWING=processor` or `=card` chooses |
| `tests/app.mjs` | Keys and clicks on the running program |
| `testdata/docx` | Word files with what the Electron version makes of them (`tools/docx-samples.mjs`) |
| `src/diagram` | Diagrams: the SVG that Mermaid makes, drawn by the window |
| `vendor/mermaid` | Mermaid itself, in [QuickJS](https://github.com/quickjs-ng/quickjs): no files, no network, little time |
| `vendor/desktop` | Blood's own package for dialogs and copied files, repaired for Windows |
| `installer` | The one for Windows, and how it is tried |
| `demo` | The film that shows the editor, and what makes it |
| `legacy` | The version before, with Electron |
