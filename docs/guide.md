# Using MoMark

All that is good to know, in detail. For what it is, see the [introduction](../README.md).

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

`examples/prova.md` shows most features, and [`demo`](../demo) makes a film of them.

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
