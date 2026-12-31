# MoMark

**A simple editor for long documents, that are plain Markdown files underneath.**

You write on the page as it will look: no symbols to learn, no preview beside it. What you save is a standard
Markdown file, that any other program can read. MoMark was made for somebody's mum, who writes long documents with many
chapters and should not have to know what Markdown is.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img alt="MoMark with a document open: its contents on the left, the page with a formula and a diagram in the middle, the imported chapters on the right" src="docs/screenshot.png">
</picture>

**[Download for Windows or Linux](https://github.com/Bugg4/momark/releases/latest)** ·
[All versions](https://github.com/Bugg4/momark/releases)

## What makes it different

- **Documents made of chapters.** A document can import others, each in a file of its own, and shows them in their
  place, as one text. Click in a chapter and write: the change goes to its file. Any heading can be moved to a new file,
  with all that is under it, and everything can be exported as a single one.
- **Contents and numbers that look after themselves.** The table of contents, the numbers of the headings (1, 1.1,
  1.2…) and those of the appendices (A, A.1…) go through all the chapters, and are always up to date.
- **Drawing on pictures, without touching them.** Arrows, circles, highlights, words and cropping. The original stays as
  it was, and what was drawn can be changed later.
- **Word documents become Markdown.** Open a `.docx` and go on writing: headings, lists, tables, notes, pictures and
  equations come with it.
- **Your file stays yours.** Only what you edit changes; the rest is left exactly as it was written.
  The settings of a document are a few readable lines at its top.
- **A small native program.** No browser inside, no account, and nothing leaves your computer.

## A closer look

**Chapters, each in its own file, on one page.** The frames show which file each part comes from; the numbers go on from
one to the next.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/chapters-dark.png"><img alt="Two imported chapters in their place on the page, with a table and a warning" src="docs/chapters.png"></picture>

**The picture editor.** A double click on a picture opens it. What you draw is kept apart from the photo.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/pictures-dark.png"><img alt="A picture of a lighthouse with an arrow, a circle and words drawn on it" src="docs/pictures.png"></picture>

| The command bar: a few letters are enough | Spelling: suggestions, and a dictionary of your own |
| --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/commands-dark.png"><img alt="The command bar, with the commands found by &quot;num hea&quot;" src="docs/commands.png"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/spelling-dark.png"><img alt="The menu of a wrong word" src="docs/spelling.png"></picture> |

**Formulas and diagrams.** Click on one to see what it is made of, and it changes while you write.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams-dark.png"><img alt="The source of a diagram, and the diagram below it" src="docs/diagrams.png" width="720"></picture>

## And what you would expect

- Formulas, in the TeX of GitHub, and all the diagrams of [Mermaid](https://mermaid.js.org)
- Tables, tasks, footnotes, callouts, code: GitHub Flavored Markdown and CommonMark
- Spell checking in Italian and English, which knows the language of each paragraph
- Tabs, search, automatic saving, and drafts that are still there the next day
- A command bar (**Ctrl+Space**) that finds every command by a few letters
- The Markdown source one key away (**Ctrl+E**), a view only to read (**Alt+Z**), and a terminal
- Light and dark, in Italian or English

## Install it

Any 64-bit PC will do, also one from 2010: without a good enough graphics card, the processor draws,
and keeps up.

- **Windows 10 or 11:** open `momark-windows-….exe`. It is not signed, so Windows warns about an unknown publisher: choose
  **More info**, then **Run anyway**. It never asks for an administrator.
- **Linux:** from 2024 on, such as Ubuntu 24.04 or Debian 13. Unpack `momark-linux-….tar.gz` anywhere and run `momark/momark`. The file dialogs need `zenity`.

Once a day MoMark looks on GitHub for a new version, and sends nothing about the documents. On Windows it updates itself when
you say so; on Linux it tells you. It can be turned off in the settings, and **Aiuto → Cerca aggiornamenti** looks at once.

MoMark starts in Italian. For English: **Visualizza → English**.

To see what it can do, open [`examples/lighthouse.md`](examples/lighthouse.md), the document of the picture above.

## More

- [Using MoMark](docs/guide.md): chapters, settings and shortcuts, in detail
- [Development](docs/development.md): how to build it, and how it works

## What is missing

- Dropping pictures or files from other programs on the window: Blood's windows do not pass them on. Paste them,
  or use the menu.
- Spelling in the source view, and in other languages.
- Screen readers see little of the page, and on Linux with Wayland there is no composed input
  (accents typed with dead keys may not work).
- On Linux each start opens a window of its own, as Ctrl+N does everywhere: they do not know about each other's tabs.
- A note with several paragraphs is edited in the list of the notes, not in the dialog.
- Long lines of code wrap instead of scrolling.
