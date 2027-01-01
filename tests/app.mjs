// Plays keys and clicks on the program, without a window, and looks at what is left in the files.
// Run with: node tests/app.mjs [part of a name]   (after ./build.sh)
// SHARD=2/4 runs the second quarter of them, MOMARK_EXE another program.
import { execFile } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const windows = process.platform === 'win32'
const program = process.env.MOMARK_EXE ?? fileURLToPath(new URL(windows ? '../out/momark.exe' : '../out/momark', import.meta.url))
const testdata = fileURLToPath(new URL('../testdata/', import.meta.url))

const BOOK = { 'a.md': 'uno\n\n!include [Cap](c.md)\n\nfine\n', 'c.md': '## Cap\n\ntesto\n' }
// Where things are in it.
const TITLE = 'click 600 254\nwait 20\n'
const BUTTON = 'click 900 218\nwait 30\n'

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100"/></svg>'
// 400 by 200, then 800 by 400, then 200 by 400.
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAZAAAADICAIAAABJdyC1AAACBUlEQVR42u3UMQ0AAAgEsdeJMDQhCxUMJE2q4IZL9QC8EAkAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMCzAsFQDDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLMCwVAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCyAOwseVzt4+FS2WQAAAABJRU5ErkJggg==', 'base64')
const LARGER = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAyAAAAGQCAIAAADZR5NjAAAF60lEQVR42u3WMQ0AAAgEsdeJMDQhCw0kjE2q4KbLdAEA8CgSAAAYLAAAgwUAYLAAADBYAAAGCwDAYAEAYLAAAAwWAIDBAgDAYAEAGCwAAIMFAGCwAAAwWAAABgsAwGABAGCwAAAMFgCAwQIAwGABABgsAACDBQCAwQIAMFgAAAYLAMBgAQBgsAAADBYAgMECAMBgAQAYLAAAgwUAgMECADBYAAAGCwAAgwUAYLAAAAwWAIDBAgDAYAEAGCwAAIMFAIDBAgAwWAAABgsAAIMFAGCwAAAMFgAABgsAwGABABgsAACDBQCAwQIAMFgAAAYLAACDBQBgsAAADBYAAAYLAMBgAQAYLAAAgwUAgMECADBYAAAGCwAAgwUAYLAAAAwWAAAGCwDAYAEAGCwAAAwWAIDBAgAwWAAABgsAAIMFAGCwAAAMFgAABgsAwGABABgsAAAMFgCAwQIAMFgAABgsAACDBQBgsAAADBYAAAYLAMBgAQAYLAAADBYAgMECADBYAAAYLAAAgwUAYLAAADBYAAAGCwDAYAEAGCwAAAwWAIDBAgAwWAAAGCwAAIMFAGCwAAAwWAAABgsAwGABABgsAAAMFgCAwQIAMFgAABgsAACDBQBgsAAAMFgAAAYLAMBgAQBgsAAADBYAgMECADBYAAAYLAAAgwUAYLAAADBYAAAGCwDAYAEAYLAAAAwWAIDBAgDAYAEAGCwAAIMFAGCwAAAwWAAABgsAwGABAGCwAAAMFgCAwQIAwGABABgsAACDBQCAwQIAMFgAAAYLAMBgAQBgsAAADBYAgMECAMBgAQAYLAAAgwUAgMECADBYAAAGCwDAYKkAAGCwAAAMFgCAwQIAwGABABgsAACDBQCAwQIAMFgAAAYLAACDBQBgsAAADBYAgMECAMBgAQAYLAAAgwUAgMECADBYAAAGCwAAgwUAYLAAAAwWAAAGCwDAYAEAGCwAAIMFAIDBAgAwWAAABgsAAIMFAGCwAAAMFgAABgsAwGABABgsAAAMFgCAwQIAMFgAAAYLAACDBQBgsAAADBYAAAYLAMBgAQAYLAAADBYAgMECADBYAAAGSwUAAIMFAGCwAAAMFgAABgsAwGABABgsAAAMFgCAwQIAMFgAABgsAACDBQBgsAAADBYAAAYLAMBgAQAYLAAADBYAgMECADBYAAAYLAAAgwUAYLAAADBYAAAGCwDAYAEAGCwAAAwWAIDBAgAwWAAAGCwAAIMFAGCwAAAwWAAABgsAwGABAGCwAAAMFgCAwQIAMFgAABgsAACDBQBgsAAAMFgAAAYLAMBgAQBgsAAADBYAgMECADBYEgAAGCwAAIMFAGCwAAAwWAAABgsAwGABAGCwAAAMFgCAwQIAwGABABgsAACDBQBgsAAAMFgAAAYLAMBgAQBgsAAADBYAgMECAMBgAQAYLAAAgwUAgMECADBYAAAGCwDAYAEAYLAAAAwWAIDBAgDAYAEAGCwAAIMFAIDBAgAwWAAABgsAAIMFAGCwAAAMFgCAwQIAwGABABgsAACDBQCAwQIAMFgAAAYLAACDBQBgsAAADBYAAAYLAMBgAQAYLAAAgwUAgMECADBYAAAGCwAAgwUAYLAAAAwWAAAGCwDAYAEAGCwAAIMFAIDBAgAwWAAABgsAAIMFAGCwAAAMFgAABgsAwGABABgsAAAMFgCAwQIAMFgAAAYLAACDBQBgsAAADBYAAAYLAMBgAQAYLAAADBYAgMECADBYAAAYLAAAgwUAYLAAAAwWAAAGCwDAYAEAGCwAAAwWAIDBAgAwWAAAGCwAAIMFAGCwAAAwWAAABgsAwGABABgsAAAMFgCAwQIAMFgAABgsAACDBQBgsAAAMFgAAAYLAMBgAQAYLAAADBYAgMECADBYAAAYLAAAgwUAYLAAADBYAAAGCwDAYAEAYLAAAAwWAIDBAgAwWAAAGCwAAIMFAGCwAAAwWAAABgsAwGABAGCwAAAMFgCAwQIAwGABABgsAACDBQBgsAAAMFgAAAYLAMBgAQBwsTCm7d3HMTMnAAAAAElFTkSuQmCC', 'base64')
const TALLER = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAMgAAAGQCAIAAABkkLjnAAACz0lEQVR42u3SQQkAAAgEwctpMDMZyxKCn4FJsGxqGs5FAoyFsTAWGAtjYSwwFsbCWGAsjIWxwFgYC2OBsTAWxgJjYSyMBcbCWBgLjIWxMBYYC2NhLDAWxsJYYCyMhbHAWBgLY4GxMBbGAmNhLIwFxsJYGAuMhbEwFhgLY2EsMBbGwlhgLIyFscBYGAtjgbEwFsYCY2EsjAXGwlgYC4yFsTAWGAtjYSwwFsbCWGAsjIWxwFgYC2NhLBUwFsbCWGAsjIWxwFgYC2OBsTAWxgJjYSyMBcbCWBgLjIWxMBYYC2NhLDAWxsJYYCyMhbHAWBgLY4GxMBbGAmNhLIwFxsJYGAuMhbEwFhgLY2EsMBbGwlhgLIyFscBYGAtjgbEwFsYCY2EsjAXGwlgYC4yFsTAWGAtjYSwwFsbCWGAsjIWxwFgYC2OBsTAWxsJYKmAsjIWxwFgYC2OBsTAWxgJjYSyMBcbCWBgLjIWxMBYYC2NhLDAWxsJYYCyMhbHAWBgLY4GxMBbGAmNhLIwFxsJYGAuMhbEwFhgLY2EsMBbGwlhgLIyFscBYGAtjgbEwFsYCY2EsjAXGwlgYC4yFsTAWGAtjYSwwFsbCWGAsjIWxwFgYC2OBsTAWxgJjYSyMhbEkwFgYC2OBsTAWxgJjYSyMBcbCWBgLjIWxMBYYC2NhLDAWxsJYYCyMhbHAWBgLY4GxMBbGAmNhLIwFxsJYGAuMhbEwFhgLY2EsMBbGwlhgLIyFscBYGAtjgbEwFsYCY2EsjAXGwlgYC4yFsTAWGAtjYSwwFsbCWGAsjIWxwFgYC2OBsTAWxgJjYSyMBcbCWBgLjIWxMBbGUgFjYSyMBcbCWBgLjIWxMBYYC2NhLDAWxsJYYCyMhbHAWBgLY4GxMBbGAmNhLIwFxsJYGAuMhbEwFhgLY2EsMBbGwlhgLIyFscBYGAtjgbEwFsYCY2EsjAXG4sMCZ4c7eA2ki64AAAAASUVORK5CYII=', 'base64')
// All of one grey: 10000 by 7000, more pixels than can be opened at once. Each block of it is two bits, both 0.
const segment = (mark, ...bytes) => Buffer.from([0xff, mark, 0, bytes.length + 2, ...bytes])
const CODES = (of) => [of, 1, ...Array(15).fill(0), 0]
const HUGE = Buffer.concat([
  Buffer.from([0xff, 0xd8]), segment(0xdb, 0, ...Array(64).fill(1)), segment(0xc0, 8, 7000 >> 8, 7000 & 255, 10000 >> 8, 10000 & 255, 1, 1, 0x11, 0),
  segment(0xc4, ...CODES(0)), segment(0xc4, ...CODES(0x10)), segment(0xda, 1, 1, 0, 0, 63, 0), Buffer.alloc((1250 * 875 * 2 + 7) >> 3), Buffer.from([0xff, 0xd9]),
])
const PHOTOS = { 'a.md': '![x](foto.png)\n', 'foto.png': PHOTO }
const DRAWN_PIE = 'prima\n\n```mermaid\npie\n    "Casa" : 50\n    "Cibo" : 30\n```\n\ndopo\n'
let sizeBefore = 0
const widthOf = (png) => Buffer.from(png, 'latin1').readUInt32BE(16)
const ARROW = 'wait 30\ndouble 500 220\nwait 60\nclick 125 66\nwait 20\ndrag 480 400 600 450\nwait 30\n'
// The photo is shown at its size in the middle of a window of 1240 by 800.
const DRAWN = /<path d="M60 74L180 124M/
const SLOWLY = (...places) => places.map(([x, y], i) => `move ${x} ${y}\nwait 20\n${i ? '' : `down ${x} ${y}\nwait 20\n`}`).join('')

/** `files` to start from, `steps` to play ({} is the folder), what the text or the files must be. */
// Files are read byte by byte.
const latin = (text) => Buffer.from(text).toString('latin1')
const cases = {
  'typing Markdown': {
    steps: 'type # Titolo\nkey Enter\ntype con **grassetto** qui\nkey Enter\ntype - uno\nkey Enter\ntype due\nkey Enter Enter\ntype > detto',
    text: '# Titolo\n\ncon **grassetto** qui\n\n- uno\n- due\n\n> detto',
  },
  'formats with the keys': {
    steps: 'type a\nkey Space Ctrl+b\ntype b\nkey Ctrl+b Space Ctrl+i\ntype c\nkey Ctrl+i Space Ctrl+u\ntype d',
    text: 'a **b** *c* <ins>d</ins>',
  },
  'save with a new name': { steps: 'type Ciao\nkey Ctrl+s\nchosen {}/nuovo.md\ntype !\nkey Ctrl+s', files: { 'nuovo.md': 'Ciao!' } },
  'what is not edited stays as it was': {
    start: { 'a.md': 'Uno\n===\n\n* a\n* b\n\n__x__ _y_\n\n+ [ ] z\n' },
    steps: 'key Ctrl+End\ntype !\nkey Ctrl+s',
    files: { 'a.md': 'Uno\n===\n\n* a\n* b\n\n__x__ _y_\n\n+ [ ] z!\n' },
  },
  'new lines of Windows are kept': { start: { 'a.md': 'uno\r\n\r\ndue\r\n' }, steps: 'type x\nkey Ctrl+s', files: { 'a.md': 'xuno\r\n\r\ndue\r\n' } },
  'undo and redo': { start: { 'a.md': 'uno\n' }, steps: 'type x\nkey Ctrl+z Ctrl+y Ctrl+z', text: 'uno\n' },
  'both views share the cursor': { start: { 'a.md': '# T\n\nuno **due** tre\n' }, steps: 'key Ctrl+End\nkey Ctrl+e\ntype !\nkey Ctrl+/\ntype ?', text: '# T\n\nuno **due** tre!?\n' },
  'closing asks for what is not saved': {
    start: { 'a.md': 'uno\n', 'b.md': 'due\n' }, open: ['a.md', 'b.md'],
    steps: 'type x\nkey Ctrl+w\nwait 30\nkey Escape\nwait 30\nkey Ctrl+w\nwait 30\nkey Enter\nwait 30\ntype y\nkey Ctrl+s',
    files: { 'b.md': 'xdue\n', 'a.md': 'yuno\n' },
  },
  'tabs with the keys of Chrome': {
    start: { 'a.md': 'a\n', 'b.md': 'b\n' }, open: ['a.md', 'b.md'],
    steps: 'key Ctrl+1\ntype 1\nkey Ctrl+Tab\ntype 2\nkey Ctrl+t\ntype 3\nkey Ctrl+1 Ctrl+s Ctrl+2 Ctrl+s',
    files: { 'a.md': '1a\n', 'b.md': '2b\n' },
  },
  'a chapter opens in a tab with its button and comes back': {
    start: BOOK,
    steps: `${BUTTON}key End\ntype itolo\nkey Ctrl+s Ctrl+w\nwait 30\ndo export\nchosen {}/tutto.md`,
    files: { 'c.md': '## Capitolo\n\ntesto\n', 'tutto.md': 'uno\n\n## Capitolo\n\ntesto\n\nfine\n' },
  },
  'a chapter is written in where it is shown': {
    start: BOOK,
    steps: `${TITLE}type itolo\nkey Enter\ntype nuovo\nkey Space Ctrl+b\ntype forte\nkey Ctrl+b Ctrl+s`,
    files: { 'a.md': BOOK['a.md'], 'c.md': '## Capitolo\n\nnuovo **forte**\n\ntesto\n' },
  },
  'undo goes back through the document and the chapter': {
    start: BOOK,
    steps: `click 600 172\nwait 20\ntype A\n${TITLE}type B\nkey Ctrl+z Ctrl+z Ctrl+y Ctrl+y Ctrl+z\nkey Ctrl+s`,
    files: { 'a.md': BOOK['a.md'].replace('uno', 'unoA'), 'c.md': BOOK['c.md'] },
  },
  'arrows go into a chapter and out of it': {
    start: BOOK,
    steps: 'key Down\ntype 1\nkey Down\ntype 2\nkey Down\ntype 3\nkey Up Up Up\ntype 4\nkey Ctrl+s',
    files: { 'a.md': (text) => /4/.test(text.split('\n')[0]) && /3/.test(text.split('\n')[4]), 'c.md': (text) => /1/.test(text.split('\n')[0]) && /2/.test(text.split('\n')[2]) },
  },
  'a chapter that also has a tab is the same text in both': {
    start: BOOK,
    // Written in its tab and not saved, then in the document, then again in its tab.
    steps: `${BUTTON}key End\ntype 1\nkey Ctrl+1\nwait 30\n${TITLE}type 2\nkey Ctrl+2\nwait 30\ntype 3\nkey Ctrl+s`,
    files: { 'c.md': (text) => /^## Cap[123]{3}\n\ntesto\n$/.test(text), 'a.md': BOOK['a.md'] },
  },
  'undo in the tab of a chapter that was changed in the document': {
    start: BOOK,
    steps: `${BUTTON}key End\ntype 1\nkey Ctrl+1\nwait 30\n${TITLE}type abc\nkey Ctrl+2\nwait 30\nkey Ctrl+z Ctrl+z Ctrl+s`,
    files: { 'c.md': BOOK['c.md'] },
  },
  'opening a chapter that was changed in place keeps the changes': {
    start: BOOK,
    steps: `${TITLE}type X\n${BUTTON}key End\ntype Y\nkey Ctrl+s`,
    files: { 'c.md': '## CapXY\n\ntesto\n' },
  },
  'closing asks about chapters too, and can forget them': {
    start: BOOK,
    steps: `${TITLE}type X\nkey Ctrl+t\nkey Ctrl+1 Ctrl+w\nwait 30\nshot {}/shot.png\nkey Escape\nwait 30\ntype Y\nkey Ctrl+w\nwait 30\nanswer 1\nwait 30`,
    files: { 'c.md': BOOK['c.md'], 'a.md': BOOK['a.md'] },
  },
  'closing can save them': { start: BOOK, steps: `${TITLE}type X\nkey Ctrl+t\nkey Ctrl+1 Ctrl+w\nwait 30\nkey Enter\nwait 30`, files: { 'c.md': '## CapX\n\ntesto\n' } },
  'a chapter changed by another program is not lost': {
    start: BOOK, steps: `${TITLE}type X\nwrite {}/c.md altro\nkey Ctrl+s\nwait 30\nkey Escape`, files: { 'c.md': 'altro' },
  },
  'and can be replaced': { start: BOOK, steps: `${TITLE}type X\nwrite {}/c.md altro\nkey Ctrl+s\nwait 30\nkey Enter\nwait 30`, files: { 'c.md': '## CapX\n\ntesto\n' } },
  'saving twice does not ask': { start: BOOK, steps: `${TITLE}type X\nkey Ctrl+s\ntype Y\nkey Ctrl+s\ntype Z\nkey Ctrl+s`, files: { 'c.md': '## CapXYZ\n\ntesto\n' } },
  'settings are those of the document, not of the chapter': {
    start: BOOK, steps: `${TITLE}do justify\ntype X\nkey Ctrl+s`,
    files: { 'a.md': `---\nmomark:\n  justify: true\n---\n\n${BOOK['a.md']}`, 'c.md': '## CapX\n\ntesto\n' },
  },
  'the source is that of the document': { start: BOOK, steps: `${TITLE}type X\nkey Ctrl+e\ntype -\nkey Ctrl+e Ctrl+s`, files: { 'a.md': (text) => text.replace('-', '') === BOOK['a.md'], 'c.md': '## CapX\n\ntesto\n' } },
  'a note in a chapter goes in its file': {
    start: BOOK, steps: `${TITLE}do note\nwait 30\ntype Nota\nkey Enter\nwait 30\nkey Ctrl+s`,
    files: { 'a.md': BOOK['a.md'], 'c.md': '## Cap[^1]\n\ntesto\n\n[^1]: Nota\n' },
  },
  'an empty chapter can be written in': {
    start: { ...BOOK, 'c.md': '' }, steps: 'click 600 246\nwait 30\ntype ciao\nkey Ctrl+s', files: { 'c.md': (text) => text.trim() === 'ciao', 'a.md': BOOK['a.md'] },
  },
  'save as elsewhere, with a chapter changed': {
    start: BOOK, steps: `${TITLE}type X\ndo saveas\nchosen {}/docx/b.md\nwait 30`,
    files: { 'docx/b.md': 'uno\n\n!include [Cap](../c.md)\n\nfine\n', 'c.md': '## CapX\n\ntesto\n', 'a.md': BOOK['a.md'] },
  },
  'find goes through the matches': { start: { 'a.md': 'uno due uno\n' }, steps: 'key Ctrl+f\nwait 30\ntype uno\nkey Enter\nkey Escape\nwait 30\ntype X', text: 'uno due X\n' },
  'long words of justified text are broken': {
    start: { 'a.md': `---\nmomark:\n  justify: true\n---\n\n${'Precipitevolissimevolmente della grammatica internazionale con le straordinarie conversazioni. '.repeat(9)}\n` },
    steps: 'wait 60\nkey Ctrl+End\ntype Fine', files: { 'a.md': (found) => found.includes('justify') },
  },
  'a formula of its own, with two dollars and Enter': { steps: 'type $$\nkey Enter\ntype a^2\nkey Enter\ntype +b\nkey Enter Enter Enter\ntype dopo', text: '$$\na^2\n+b\n$$\n\ndopo', loose: true },
  'a diagram to start from, and its text is changed': {
    steps: 'type prima\nkey Enter\ndo diagram\nwait 20\ntype \nkey Enter\ntype C --> D\nkey Enter Enter Enter\ntype dopo', loose: true,
    text: 'prima\n\n```mermaid\nflowchart TD\n    A[Inizio] --> B{Va bene?}\n    B -->|S\xc3\xac| C[Fine]\n    B -->|No| A\nC --> D\n```\n\ndopo',
  },
  'a click on a diagram opens its source, Ctrl+A takes all of it, Esc closes it': {
    start: { 'a.md': DRAWN_PIE }, steps: 'wait 40\nclick 620 400\nwait 30\nkey Ctrl+a\ntype pie\nkey Escape\nwait 20\nkey Down Home\ntype X\nkey Ctrl+s', files: { 'a.md': 'prima\n\n```mermaid\npie\n```\n\nXdopo\n' },
  },
  'twice, Ctrl+A takes all the document': { start: { 'a.md': 'uno\n\n```\ndue\n\ntre\n```\n\nfine\n' }, steps: 'key Ctrl+Home Down Down\nkey Ctrl+a\ntype X\nkey Ctrl+a Ctrl+a\ntype Y', text: 'Y\n' },
  'a click beside the source closes it, and changes nothing': {
    start: { 'a.md': DRAWN_PIE }, steps: 'wait 40\nclick 620 400\nwait 30\nclick 300 230\nwait 20\nkey Del\nkey Ctrl+z\nkey Ctrl+Home\ntype X\nkey Ctrl+s', files: { 'a.md': `X${DRAWN_PIE}` },
  },
  'after Esc one goes on writing next to a formula': { start: { 'a.md': 'sia $x$ qui\n' }, steps: 'key Home Right Right Right Right Right\nwait 20\nkey Escape\ntype !\nkey Ctrl+s', files: { 'a.md': 'sia $x$! qui\n' } },
  'a diagram is shown large, and nothing changes': {
    start: { 'a.md': DRAWN_PIE }, steps: 'wait 40\nright 620 400\nwait 20\nkey Escape\ndo show\nwait 20\ndrag 600 400 700 450\ntype X\nkey Escape\nwait 20\nkey Ctrl+Home\ntype Y\nkey Ctrl+s', files: { 'a.md': `Y${DRAWN_PIE}` },
  },
  'a formula in the line, from its key, and around what is selected': {
    steps: 'type sia \ndo formula\ntype x^2\nkey Right\ntype  e y\nkey Shift+Left\ndo formula\nkey End\ntype .', text: 'sia $x^2$ e $y$.',
  },
  'the cursor goes into a formula and out of it': {
    start: { 'a.md': 'a $x+y$ b\n' }, steps: 'key Home Right Right Right Right\ntype 2\nkey End\ntype !\nkey Home Right Right Right Right Right Right Right Right Right\ntype ,', text: 'a $x2+y$ ,b!\n', loose: true,
  },
  'capital letters are only shown, and written by the export': {
    start: { 'a.md': '# uno due\n\n!include [C](c.md)\n', 'c.md': '# tre\n' },
    steps: 'do capitals\ntype mille \nkey Ctrl+s\ndo export\nchosen {}/tutto.md\nwait 30',
    files: { 'a.md': '---\nmomark:\n  heading-case-1: upper\n---\n\n# mille uno due\n\n!include [C](c.md)\n', 'c.md': '# tre\n', 'tutto.md': '# MILLE UNO DUE\n\n# TRE\n' },
  },
  'settings go in the front matter': { start: { 'a.md': '# T\n' }, steps: 'do justify\ndo georgia', text: '---\nmomark:\n  font: Liberation Serif\n  justify: true\n---\n\n# T\n' },
  'a table and its cells': {
    steps: 'do table\ntype a\nkey Tab\ntype b\nkey Tab\ntype c\nkey Tab\ntype d',
    text: '| a | b | c |\n| --- | --- | --- |\n| d | | |\n| | | |', loose: true,
  },
  'a note': { start: { 'a.md': 'testo\n' }, steps: 'key End\ndo note\nwait 30\ntype La nota\nkey Enter', text: 'testo[^1]\n\n[^1]: La nota\n' },
  'a link': { start: { 'a.md': 'uno due\n' }, steps: 'key Shift+Right Shift+Right Shift+Right Ctrl+k\nwait 30\ntype example.org\nkey Enter', text: '[uno](https://example.org) due\n' },
  'cut and paste': { start: { 'a.md': 'uno **due** tre\n' }, steps: 'key Ctrl+a Ctrl+x\nwait 20\nkey Ctrl+z', text: 'uno **due** tre\n' },
  'changes of other programs are not lost': {
    start: { 'a.md': 'uno\n' }, steps: 'type x\nwrite {}/a.md altro\nkey Ctrl+s\nwait 30\nkey Escape', files: { 'a.md': 'altro' }, text: 'xuno\n',
  },
  'a Word document': {
    steps: 'do word\nchosen {}/docx/pictures.docx\nchosen {}/libro.md\nwait 50',
    files: { 'libro.md': (text) => text.includes('<img src="images/libro-1.png" alt="A cat" width="300">'), 'images/libro-1.png': (text) => text.length > 0 },
  },
  'what is not Word says so': { start: { 'x.docx': 'no' }, steps: 'do word\nchosen {}/x.docx\nkey Enter\nwait 30\ntype ok', text: 'ok' },
  'the hand on links comes and goes with Ctrl alone': {
    start: { 'a.md': '[uno due tre quattro](http://x.it)\n' },
    steps: 'move 400 162\nwait 20\npointer {}/before\nmods 1\npointer {}/with\nmods 0\npointer {}/after',
    files: { before: 'text', with: 'hand', after: 'text' },
  },
  // 260 high at first, at the bottom of 800.
  'the terminal is made taller from its edge': {
    steps: 'do terminal\nwait 60\nmove 600 543\nwait 20\npointer {}/edge\ndrag 600 543 600 343\nwait 30\nwait 30\nmove 600 543\nwait 20\npointer {}/before\nmove 600 343\nwait 20\npointer {}/now\ndrag 600 343 600 5\nwait 30\nwait 30\nmove 600 231\nwait 20\npointer {}/most\nwait 30',
    files: { edge: 'resize-up', before: 'arrow', now: 'resize-up', most: 'resize-up' },
  },
  'a picture is moved and resized with the mouse': {
    start: { 'a.md': '![p](p.svg)\n\nuno\n\ndue\n', 'p.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100"/></svg>' },
    // Slowly, as the window is drawn again at each step.
    steps: 'wait 30\nmove 400 200\nwait 20\ndown 400 200\nwait 20\nmove 400 230\nwait 20\nmove 400 700\nwait 20\nup 400 700\nwait 30\nmove 548 340\nwait 20\ndown 548 340\nwait 20\nmove 498 340\nwait 20\nup 498 340',
    text: 'uno\n\ndue\n\n<img src="p.svg" alt="p" width="150">\n',
  },
  'the photo of a phone with too many pixels is shown and drawn on': {
    start: { 'a.md': '![x](foto.jpg)\n', 'foto.jpg': HUGE }, steps: `${ARROW}key Escape\nwait 60\nkey Ctrl+s`,
    files: { 'a.md': '![x](foto.svg)\n', 'foto.svg': (text) => /viewBox="0 0 10000 7000"/.test(text) && text.includes('<path d="M') },
  },
  'an update waits for what is not saved, and nothing happens if that is cancelled': {
    start: { 'a.md': 'uno\n' }, steps: 'type x\nwait 20\nupdate ready 9.9.9\nwait 30\nclick 1130 758\nwait 30\nanswer 2\nwait 30\ntype y\nkey Ctrl+s', files: { 'a.md': 'xyuno\n' },
  },
  'and closes MoMark when all is saved': {
    start: { 'a.md': 'uno\n' }, steps: 'update ready 9.9.9\nwait 30\nclick 1130 758\nwait 30\ntype y\nkey Ctrl+s', files: { 'a.md': 'uno\n' },
  },
  'in a box the cursor stays where one writes': {
    start: { 'a.md': 'uno\n' }, steps: 'key End\nkey Ctrl+Alt+f\nwait 30\ntype ciao mondo\nwait 20\nclick 456 282\nwait 20\ntype X\nwait 20\ntype Y\nwait 20\ntype Z\nwait 20\nkey Enter',
    text: (text) => text.includes(': ciaoXYZ mondo'),
  },
  'and what is chosen there with the mouse is written over': {
    start: { 'a.md': 'uno\n' }, steps: 'key End\nkey Ctrl+Alt+f\nwait 30\ntype ciao mondo\nwait 20\ndown 429 282\nwait 20\nmove 440 282\nwait 20\nmove 456 282\nwait 20\nup 456 282\nwait 20\ntype X\nwait 20\nkey Enter',
    text: (text) => text.includes(': X mondo'),
  },
  'two clicks in a box choose a word': {
    start: { 'a.md': 'uno\n' }, steps: 'key End\nkey Ctrl+Alt+f\nwait 30\ntype ciao mondo\nwait 20\nclick 480 282\nwait 20\nclick 480 282\nwait 20\ntype X\nwait 20\nkey Enter',
    text: (text) => text.includes(': ciao X'),
  },
  'the right button cuts and pastes in a box, and the keys undo it': {
    start: { 'a.md': 'uno\n' }, steps: `key End\nkey Ctrl+Alt+f\nwait 30\ntype ciao mondo\nwait 20\nkey Shift+Left Shift+Left Shift+Left Shift+Left Shift+Left\nwait 20\nrightdown 500 282\nwait 30\nclick 560 303\nwait 20\nwait 20
key Home\nwait 20\nrightdown 500 282\nwait 30\nclick 560 359\nwait 20\nwait 20\nkey Ctrl+z\nwait 20\nkey Ctrl+y\nwait 20\ntype !\nwait 20\nkey Enter`,
    text: (text) => text.includes(': mondo!ciao'),
  },
  'a table copied from a page divides the paragraph, and is undone at once': {
    start: { 'a.md': 'uno due\n\nfine\n', 'c.html': '<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>' },
    steps: 'key Right Right Right\npaste {}/c.html\nkey Ctrl+s\nwait 20\nkey Ctrl+z',
    files: { 'a.md': 'uno\n\n| a   | b   |\n| --- | --- |\n| 1   | 2   |\n\ndue\n\nfine\n' }, text: 'uno due\n\nfine\n',
  },
  'a picture is cut from a document and pasted in one of another folder': {
    start: { 'a.md': 'uno\n\n![p](img/p.svg)\n\ndue\n', 'img/p.svg': PICTURE, 'sub/b.md': 'tre\n' }, open: ['a.md', 'sub/b.md'],
    steps: 'key Ctrl+1\nwait 40\nclick 400 230\nwait 20\nkey Ctrl+x Ctrl+s Ctrl+2\nwait 20\nkey End Ctrl+v Ctrl+s',
    files: { 'a.md': 'uno\n\ndue\n', 'sub/b.md': 'tre![p](../img/p.svg)\n' },
  },
  'copied text keeps its links and sizes': {
    start: { 'a.md': '[x](c.md) <img src="p.svg" alt="p" width="50">\n', 'p.svg': PICTURE, 'sub/b.md': '\n' }, open: ['a.md', 'sub/b.md'],
    steps: 'key Ctrl+1\nwait 40\nkey Ctrl+a Ctrl+c Ctrl+2\nwait 20\nkey Ctrl+v Ctrl+s',
    files: { 'sub/b.md': (text) => text.trim() === '[x](../c.md) <img src="../p.svg" alt="p" width="50">' },
  },
  'a picture is dragged into a chapter, and back with undo': {
    start: { 'a.md': '![p](img/p.svg)\n\n!include [Cap](sub/c.md)\n', 'img/p.svg': PICTURE, 'sub/c.md': 'testo\n' },
    steps: `wait 40\n${SLOWLY([400, 200], [400, 230], [420, 348])}up 420 348\nwait 20\nkey Ctrl+s\ntext {}/moved\nkey Ctrl+z Ctrl+s`,
    files: { moved: '!include [Cap](sub/c.md)\n', 'a.md': '![p](img/p.svg)\n\n!include [Cap](sub/c.md)\n', 'sub/c.md': 'testo\n' },
  },
  'a picture is dragged out of a chapter': {
    start: { 'a.md': '!include [Cap](sub/c.md)\n\nfine\n', 'p.svg': PICTURE, 'sub/c.md': 'testo\n\n![p](../p.svg)\n' },
    steps: `wait 40\n${SLOWLY([400, 290], [400, 320], [400, 700])}up 400 700\nwait 20\nkey Ctrl+s`,
    files: { 'a.md': '!include [Cap](sub/c.md)\n\nfine\n\n![p](p.svg)\n', 'sub/c.md': 'testo\n' },
  },
  'a picture is dragged to another document over its tab': {
    start: { 'a.md': 'uno\n\n![p](img/p.svg)\n', 'img/p.svg': PICTURE, 'sub/b.md': 'tre\n' }, open: ['a.md', 'sub/b.md'],
    steps: `key Ctrl+1\nwait 40\n${SLOWLY([400, 230], [400, 180], [300, 54])}wait 400\nwait 20\n${'move 400 300\nwait 20\n'}up 400 300\nwait 20\nkey Ctrl+s Ctrl+1 Ctrl+s`,
    files: { 'a.md': 'uno\n', 'sub/b.md': 'tre\n\n![p](../img/p.svg)\n' },
  },
  'and Esc leaves it where it was': {
    start: { 'a.md': 'uno\n\n![p](img/p.svg)\n', 'img/p.svg': PICTURE }, steps: `wait 40\n${SLOWLY([400, 230], [400, 180], [400, 150])}key Escape\nup 400 150\nwait 20\nkey Ctrl+s`,
    files: { 'a.md': 'uno\n\n![p](img/p.svg)\n' },
  },
  'a callout is chosen from the menu, and changed by clicking its title': {
    start: { 'a.md': 'uno\n\ndue\n' },
    // The menu of the button, then the word of the title, then the fourth line of its menu.
    steps: 'do quotes\nwait 20\nclick 660 238\nwait 20\ntype X\nclick 400 167\nwait 20\nclick 420 280\nwait 20\ntype Y\nkey Ctrl+s',
    files: { 'a.md': '> [!IMPORTANT]\n> YXuno\n\ndue\n' },
  },
  'a callout typed by hand, also in a chapter, and exported': {
    start: { 'a.md': '!include [C](c.md)\n\nfine\n', 'c.md': 'uno\n' },
    steps: 'click 600 208\nwait 20\nkey End Enter\ntype > [!WARNING]\ntype attento\nkey Ctrl+s\ndo export\nchosen {}/tutto.md',
    files: { 'c.md': 'uno\n\n> [!WARNING]\n> attento\n', 'tutto.md': 'uno\n\n> [!WARNING]\n> attento\n\nfine\n' },
  },
  'Enter after the title of a callout goes in it, and the next one out': { steps: 'type > [!TIP]\nkey Enter\ntype uno\nkey Enter Enter\ntype due\nkey Enter\ntype > [!TIP]\nkey Enter Enter\ntype tre', text: '> [!TIP]\n> uno\n\ndue\n\n> [!TIP]\n\ntre' },
  'the document and its chapters save themselves': {
    start: BOOK, steps: `type x\n${TITLE}type X\nlater\nwait 20\nwait 20\nwait 20`,
    files: { 'a.md': 'xuno\n\n!include [Cap](c.md)\n\nfine\n', 'c.md': '## CapX\n\ntesto\n' },
  },
  'but never over what another program wrote': { start: { 'a.md': 'uno\n' }, steps: 'type x\nwrite {}/a.md altro\nlater\nwait 20\nwait 20', files: { 'a.md': 'altro' }, text: 'xuno\n' },
  'a chapter changed in place goes on in its own tab, and is asked for once': {
    start: BOOK, steps: `${TITLE}type X\n${BUTTON}key End\ntype Y\nkey Ctrl+w\nwait 30\nanswer 0\nwait 30\nkey Ctrl+w\nwait 30`,
    files: { 'a.md': BOOK['a.md'], 'c.md': '## CapXY\n\ntesto\n' },
  },
  'changes that are not wanted go away, also those of the chapters': {
    start: { ...BOOK, 'b.md': 'due\n' }, open: ['b.md', 'a.md'], steps: `${TITLE}type X\nkey Ctrl+w\nwait 30\nanswer 1\nwait 30\nkey Ctrl+Shift+t\nwait 30\ntype z\nkey Ctrl+s\nwait 20`,
    files: { 'a.md': 'zuno\n\n!include [Cap](c.md)\n\nfine\n', 'c.md': BOOK['c.md'] },
  },
  'what is selected stays selected when it becomes a list': { start: { 'a.md': '- [ ] x\n- [x] y\n' }, steps: 'key Shift+Down\ndo numbers\ntype @', text: '1. @y\n' },
  'points become numbers from 1': { start: { 'a.md': '- a\n- b\n- c\n' }, steps: 'do all\ndo numbers', text: '1. a\n2. b\n3. c\n' },
  'two lines become one title, and the cursor stays in its word': { start: { 'a.md': 'uno\\\ndue\n' }, steps: 'key Down Right\ndo h2\ntype @', text: '## uno d@ue\n' },
  'an arrow on a photo goes in a file next to it': {
    start: PHOTOS, steps: `${ARROW}key Escape\nwait 30\nkey Ctrl+s`,
    files: { 'a.md': '![x](foto.svg)\n', 'foto.svg': (text) => DRAWN.test(text) && text.includes(PHOTO.toString('base64')), 'foto.png': (text) => text === PHOTO.toString('latin1') },
  },
  'and can be moved, and changed, later': {
    start: PHOTOS, steps: `${ARROW}key Escape\nwait 60\nwait 60\ndouble 500 220\nwait 60\ndrag 540 425 560 435\nwait 20\ndrag 620 460 720 400\nwait 20\nclick 399 66\nwait 20\nkey Escape`,
    files: { 'foto.svg': (text) => /<path d="M80 84L300 74M.*stroke="#1d6fe0"/.test(text) && text.split('<path').length === 2 },
  },
  'or undone, and then nothing is written': { start: PHOTOS, steps: `${ARROW}key Ctrl+z\nwait 20\nkey Escape\nwait 30\nkey Ctrl+s`, files: { 'a.md': PHOTOS['a.md'], 'foto.svg': null } },
  'without drawings the document has the photo again': {
    start: PHOTOS, steps: `${ARROW}key Escape\nwait 60\nwait 60\ndouble 500 220\nwait 60\nclick 540 425\nwait 20\nkey Del\nwait 20\nkey Escape\nwait 30\nkey Ctrl+s`, files: { 'a.md': PHOTOS['a.md'] },
  },
  'words on a photo': {
    start: PHOTOS, steps: `wait 30\ndouble 500 220\nwait 60\nclick 230 66\nwait 20\nclick 500 400\nwait 30\ntype è <qui>\nkey Enter\nwait 20\nkey Escape`,
    files: { 'foto.svg': (text) => />Ã¨ &#60;qui&#62;<\/text>/.test(text) },
  },
  'the other files of the folder are not written over': { start: { ...PHOTOS, 'foto.svg': 'mio' }, steps: `${ARROW}key Escape\nwait 30\nkey Ctrl+s`, files: { 'a.md': '![x](foto-2.svg)\n', 'foto.svg': 'mio' } },
  'a larger version of the photo is taken by itself': {
    start: { ...PHOTOS, 'larger.png': LARGER }, steps: `${ARROW}key Escape\nwait 30\nkey Ctrl+s\ncopy {}/larger.png {}/foto.png\ndouble 500 220\nwait 60\nkey Escape`,
    files: { 'foto.svg': (text) => /<path d="M120 148L360 248M/.test(text) && text.includes(LARGER.toString('base64')) },
  },
  'one with another shape only if wanted': {
    start: { ...PHOTOS, 'taller.png': TALLER }, steps: `${ARROW}key Escape\nwait 30\nkey Ctrl+s\ncopy {}/taller.png {}/foto.png\ndouble 500 220\nwait 60\nkey Escape\nwait 30\nkey Escape`,
    files: { 'foto.svg': (text) => DRAWN.test(text) && text.includes(PHOTO.toString('base64')) },
  },
  'and then it is taken': {
    start: { ...PHOTOS, 'taller.png': TALLER }, steps: `${ARROW}key Escape\nwait 30\nkey Ctrl+s\ncopy {}/taller.png {}/foto.png\ndouble 500 220\nwait 60\nanswer 0\nwait 30\nkey Escape`,
    files: { 'foto.svg': (text) => text.includes('viewBox="0 0 200 400"') && text.includes(TALLER.toString('base64')) },
  },
  'a photo is cropped, and nothing of it is lost': {
    start: PHOTOS, steps: `${ARROW}click 265 66\nwait 20\ndrag 420 326 520 376\nwait 20\nkey Escape\nwait 20\nkey Escape\nwait 30\nkey Ctrl+s`,
    files: { 'a.md': '![x](foto.svg)\n', 'foto.svg': (text) => text.includes('width="300" height="150" viewBox="100 50 300 150"') && DRAWN.test(text) && text.includes(PHOTO.toString('base64')) },
  },
  'drawings on a cropped photo are where they are seen': {
    start: PHOTOS, steps: `wait 30\ndouble 500 220\nwait 60\nclick 265 66\nwait 20\ndrag 420 326 520 376\nwait 20\nkey Enter\nwait 20\nclick 125 66\nwait 20\ndrag 480 361 580 411\nwait 20\nkey Escape`,
    files: { 'foto.svg': (text) => text.includes('<path d="M110 60L210 110M') },
  },
  'without the crop the photo is back': {
    start: PHOTOS, steps: `wait 30\ndouble 500 220\nwait 60\nclick 265 66\nwait 20\ndrag 420 326 520 376\nwait 20\nkey Escape Escape\nwait 60\nwait 60\ndouble 500 220\nwait 60\nclick 265 66\nwait 20\nclick 342 66\nwait 20\nkey Escape Escape\nwait 30\nkey Ctrl+s`,
    files: { 'a.md': PHOTOS['a.md'] },
  },
  'a crop is undone': { start: PHOTOS, steps: `wait 30\ndouble 500 220\nwait 60\nclick 265 66\nwait 20\ndrag 420 326 520 376\nwait 20\nkey Ctrl+z\nwait 20\nkey Escape Escape\nwait 30`, files: { 'foto.svg': null } },
  'the folder of an imported file is shown': {
    start: { 'a.md': '!include [C](parti/c.md)\n', 'parti/c.md': '# C\n' }, steps: 'wait 30\npartmenu 1 1000 180\nwait 30\nclick 1030 226\nwait 200', called: /^xdg-open .*\/parti\n$/,
  },
  'the list of the imported files folds without opening them': {
    start: { 'a.md': '!include [C](c.md)\n', 'c.md': '!include [D](d.md)\n', 'd.md': 'd\n' }, steps: 'wait 30\nclick 1042 177\nwait 30\ntext {}/one\nclick 1100 177\nwait 30\ntext {}/two',
    files: { one: '!include [C](c.md)\n', two: '!include [D](d.md)\n' },
  },
  'commands from the bar, on what is selected': {
    start: { 'a.md': 'uno due\n' }, steps: 'key Ctrl+Shift+Right\nkey Ctrl+Space\nwait 20\ntype grs\nkey Enter\nwait 20\nkey Ctrl+Space\nwait 20\ntype salva\nkey Enter\nwait 20',
    files: { 'a.md': (text) => /^\*\*uno\*\* ?due\n$/.test(text) },
  },
  'with nothing selected there is nothing to make bold': {
    start: { 'a.md': 'uno due\n' }, steps: 'key Ctrl+Space\nwait 20\ntype grs\nkey Enter\nwait 20\nkey Escape\nwait 20\ntype x', text: 'xuno due\n',
  },
  'the bar goes with the arrows, and forgives a mistake': {
    start: { 'a.md': 'uno\n' }, steps: 'key Ctrl+Space\nwait 20\ntype gusttificato\nkey Enter\nwait 20\nkey Ctrl+Space\nwait 20\ntype titolo\nkey Down Up\nwait 20\nkey Enter\nwait 20',
    text: '---\nmomark:\n  justify: true\n---\n\n# uno\n',
  },
  'another document by some letters of its name': {
    start: { 'a.md': 'a\n', 'libro/parte seconda.md': 'x\n', 'libro/altro.md': 'y\n' }, steps: 'key Ctrl+p\nwait 20\ntype prtsec\nkey Enter\nwait 30\ntype Z', text: 'Zx\n',
  },
  'Ctrl+P and Enter go to the other tab and back': {
    start: { 'a.md': 'a\n', 'b.md': 'b\n' }, open: ['a.md', 'b.md'], steps: 'key Ctrl+p\nwait 20\nkey Enter\nwait 20\ntype 1\nkey Ctrl+s Ctrl+p\nwait 20\nkey Enter\nwait 20\ntype 2\nkey Ctrl+s',
    files: { 'a.md': '1a\n', 'b.md': '2b\n' },
  },
  'and to a title': { start: { 'a.md': '# Uno\n\nx\n\n## Due cose\n\ny\n' }, steps: 'key Ctrl+p\nwait 20\ntype @duc\nkey Enter\nwait 30\ntype !', text: '# Uno\n\nx\n\n## Due cose!\n\ny\n' },
  'titles only, after @, and also in zen': {
    start: { 'a.md': '# duca\n\nx\n', 'duca.md': 'altro\n' }, steps: 'key Alt+z\nwait 30\nkey Ctrl+p\nwait 20\ntype @duca\nkey Enter\nwait 30\nkey Alt+z\nwait 30\ntype !', text: '# duca!\n\nx\n',
  },
  'Alt+Z as Linux tells it, on and off': { start: { 'a.md': 'uno\n' }, steps: 'alt z\nwait 30\ntype X\nalt z\nwait 30\ntype Y\nalt Z\nwait 30\ntype X\nalt Z\nwait 30\ntype W', text: 'YWuno\n' },
  'zen can only be read': {
    start: { ...BOOK, 'a.md': '- [ ] uno\n\n!include [Cap](c.md)\n\nfine\n' }, steps: 'key Alt+z\nwait 30\ntype X\nkey Enter Back Del Tab Ctrl+x Ctrl+b Ctrl+v Ctrl+z Space\nwait 20\nkey Home\nclick 300 50\nclick 700 700\nwait 20\ntype Y\ntext {}/zen\nkey Escape\nwait 30\nkey Ctrl+Home\ntype Z',
    files: { zen: '- [ ] uno\n\n!include [Cap](c.md)\n\nfine\n' }, text: (text) => text.includes('Zuno'),
  },
  'a link in zen opens with one click': { start: { 'a.md': '[link](https://example.com)\n' }, steps: 'key Alt+z\nwait 40\nclick 280 52\nwait 200', called: /^xdg-open https:\/\/example.com\n$/ },
  'a title goes in a file of its own': {
    start: { 'a.md': '# A\n\n## B\n\nuno[^1]\n\n### C\n\ndue\n\n## D\n\n[^1]: nota\n' },
    steps: `right 354 250\nwait 30\ndo split\nwait 30\nkey Ctrl+a\ntype parti/bi\nkey Enter\nwait 30\nkey Ctrl+s`,
    files: { 'a.md': '# A\n\n!include [bi](parti/bi.md)\n\n## D\n', 'parti/bi.md': '## B\n\nuno[^1]\n\n### C\n\ndue\n\n[^1]: nota\n' },
  },
  'never over another file': {
    start: { 'a.md': '# A\n\n## B\n\nuno\n', 'B.md': 'mio' }, steps: `right 354 250\nwait 30\ndo split\nwait 30\nkey Enter\nwait 30\nkey Escape`,
    text: '# A\n\n## B\n\nuno\n', files: { 'B.md': 'mio' },
  },
  'and the new file can be written in at once': {
    start: { 'a.md': '# A\n\n## B\n\nuno\n' }, steps: `right 354 250\nwait 30\ndo split\nwait 30\nkey Enter\nwait 30\nclick 400 255\nwait 20\nkey End\ntype X\nkey Ctrl+s`,
    files: { 'a.md': '# A\n\n!include [B](B.md)\n', 'B.md': (text) => text.includes('X') },
  },
  'the folder of a picture is shown': { start: { 'a.md': '![x](img/foto.png)\n', 'img/foto.png': PHOTO }, steps: 'wait 30\ndo showpicture\nwait 200', called: /^xdg-open .*\/img\n$/ },
  'the folder of the settings is opened from the command bar': { start: { 'a.md': 'x\n' }, steps: 'wait 30\nkey Ctrl+Space\nwait 30\ntype cartella impostazioni\nkey Enter\nwait 200', called: /^xdg-open .*\/data\n$/, files: { 'data/settings.json': (text) => JSON.parse(text).language === 'it' } },
  'closing the window while drawing loses nothing': { start: PHOTOS, steps: `${ARROW}do closewindow\nwait 30\nanswer 0\nwait 30`, files: { 'a.md': '![x](foto.svg)\n', 'foto.svg': (text) => DRAWN.test(text) } },
  'what the version before had open comes back, also text without a file': {
    start: {
      'mio.md': 'mio\n', 'data/before/language': 'en',
      'data/before/session.json': (folder) => JSON.stringify({ recent: ['/x.md'], windows: [{ active: 1, tabs: [{ path: join(folder, 'mio.md'), position: { top: 3, cursor: { block: 0 } } }, { path: null, draft: 'mai salvato' }] }] }),
    },
    open: [], steps: 'key Ctrl+Home\ntype X\ntext {}/one\nkey Ctrl+1\ntype Y\ntext {}/two', files: { one: 'Xmai salvato', two: 'Ymio\n' },
  },
  'the files of 0.5 go to their new places, and nothing else is touched': {
    start: {
      'data/blood/session.json': JSON.stringify({ tabs: [{ path: '', draft: 'mai salvato', cursor: 0, scroll: 0 }], active: 0, recent: ['/x.md'], language: 'en', contents_open: false, imports_open: true, autosave: 5, zoom: 0, terminal_height: 300 }),
      'data/blood/copied.json': '{}', 'data/blood/mio.txt': 'mio',
    },
    open: [], steps: 'key Ctrl+Home\ntype X', text: 'Xmai salvato',
    files: {
      'data/settings.json': (text) => { const s = JSON.parse(text); return s.language === 'en' && s.autosave === 5 && !s.contents_open && !('tabs' in s) },
      'data/session.json': (text) => { const s = JSON.parse(text); return s.recent[0] === '/x.md' && !('language' in s) },
      'data/blood/session.json': null, 'data/blood/copied.json': null, 'data/blood/mio.txt': 'mio',
    },
  },
  'a wrong word is corrected from its menu': {
    start: { 'a.md': 'Non so perche il computer si spegne sempre.\n' }, steps: 'wait 30\nright 430 150\nshot {}/menu.png\nkey Escape\nright 430 150\ndo suggestion\nkey Ctrl+s',
    files: { 'a.md': latin('Non so perché il computer si spegne sempre.\n'), 'data/dictionary.txt': null },
  },
  'a word is ignored in the document': {
    start: { 'a.md': 'Oggi ho visto zorblax nel giardino di casa.\n' }, steps: 'wait 30\nkey Home Ctrl+Right Ctrl+Right Ctrl+Right\nkey Right Right\ndo ignore\nkey Ctrl+s',
    files: { 'a.md': '---\nmomark:\n  spellcheck-ignore: [zorblax]\n---\n\nOggi ho visto zorblax nel giardino di casa.\n' },
  },
  'a word goes in the dictionary, with those already there and without its article': {
    start: { 'a.md': "Oggi l'Aspromark nel giardino di casa.\n", 'data/dictionary.txt': 'Bevilacqua\n' }, steps: 'wait 30\nkey Home Ctrl+Right\nkey Right Right Right Right\ndo learn\ndo learn\nkey Ctrl+s',
    files: { 'a.md': "Oggi l'Aspromark nel giardino di casa.\n", 'data/dictionary.txt': 'Aspromark\nBevilacqua\n' },
  },
  'the old folder goes away when nothing else is in it': {
    start: { 'data/blood/session.json': '{"tabs":[],"active":0,"recent":[],"language":"it"}', 'data/blood/window': '12', 'data/blood/.running.lock': '', 'data/blood/.asking.lock': '' },
    open: [], steps: 'type x', files: { 'data/blood': null, 'data/session.json': (text) => text.length > 0 },
  },
  'the zoom changes what is in the window, not its size': {
    start: { 'a.md': '# T\n' }, steps: 'wait 30\nshot {}/before.png\nkey Ctrl++ Ctrl++ Ctrl++\nwait 30\nshot {}/large.png\nkey Ctrl+0 Ctrl+- Ctrl+- Ctrl+- Ctrl+- Ctrl+- Ctrl++\nwait 30\nshot {}/small.png',
    files: { 'before.png': (png) => (sizeBefore = widthOf(png)) > 0, 'large.png': (png) => Math.abs(widthOf(png) - sizeBefore) <= 3, 'small.png': (png) => Math.abs(widthOf(png) - sizeBefore) <= 3 },
  },
  'a number whose source changed is changed where it is said': {
    start: { 'a.md': '<!-- momark: source p.txt#L1 "Caffè: 1,20 €" -->\nUn caffè costa 1,20 €.\n\nfine\n', 'p.txt': 'Prezzi\nCaffè: 1,30 €\n' },
    steps: 'wait 30\ndo check\nwait 30\nkey Enter\nwait 30\nkey Ctrl+s',
    files: { 'a.md': latin('<!-- momark: source p.txt#L2 "Caffè: 1,30 €" -->\nUn caffè costa 1,30 €.\n\nfine\n') },
  },
  'undo brings back the text and its link together': {
    start: { 'a.md': '<!-- momark: source p.txt#L1 "a 1" -->\nE 1.\n', 'p.txt': 'a 2\n' },
    steps: 'wait 30\ndo check\nkey Enter\nwait 30\nkey Ctrl+z',
    text: '<!-- momark: source p.txt#L1 "a 1" -->\nE 1.\n',
  },
  'a source that changes while it is looked at': {
    start: { 'a.md': '<!-- momark: source c.py#L1-L2 -->\n```python\na\nb\n```\n', 'c.py': 'a\nb\n' },
    steps: 'wait 30\nwrite {}/c.py a\nwait 1600\ndo check\nkey Enter\nwait 30',
    text: '<!-- momark: source c.py#L1 -->\n```python\na\n```\n',
  },
  'text is linked to the lines that are clicked': {
    start: { 'a.md': '- uno\n- due\n\nfine\n', 'p.txt': 'x\n"y" -->\nz\n' },
    steps: 'do sourcelink\nchosen {}/p.txt\nwait 30\ndo line1\ndo line2\nkey Enter\nwait 30',
    text: '<!-- momark: source p.txt#L2-L3 "\\"y\\" -\\-\\>\\nz" -->\n- uno\n- due\n\nfine\n'.replace('-\\-', '--'),
  },
  'code comes from a file, and its link goes with it': {
    start: { 'a.md': 'uno\n', 'c d.py': 'x = 1\ny = 2\n' },
    steps: 'key Ctrl+End\ndo sourcecode\nchosen {}/c d.py\nwait 30\ndo line1\nkey Enter\nwait 30\nkey Ctrl+s\ndo export\nchosen {}/tutto.md',
    files: { 'a.md': 'uno\n\n<!-- momark: source c%20d.py#L2 -->\n```python\ny = 2\n```\n', 'tutto.md': 'uno\n\n```python\ny = 2\n```\n' },
  },
  'a link in a chapter is changed in the chapter': {
    start: { 'a.md': 'uno\n\n!include [C](s/c.md)\n', 's/c.md': '<!-- momark: source p.txt#L1 "a 1" -->\nE 1.\n', 's/p.txt': 'a 2\n' },
    steps: 'wait 30\ndo check\nkey Enter\nwait 30\nkey Ctrl+s',
    files: { 'a.md': 'uno\n\n!include [C](s/c.md)\n', 's/c.md': '<!-- momark: source p.txt#L1 "a 2" -->\nE 2.\n' },
  },
  'a picture of the window': { start: { 'a.md': '# T\n' }, steps: 'do settings\nshot {}/shot.png', files: { 'shot.png': (text) => text.length > 5000 } },
}

const tidy = (text) => text.replace(/ +/g, ' ')

function play(name, { start = {}, open, steps, text, files = {}, called, loose }) {
  const folder = mkdtempSync(join(tmpdir(), 'momark-test-'))
  for (const [path, content] of Object.entries(start)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), typeof content === 'function' ? content(folder) : content)
  }
  cpSync(join(testdata, 'docx'), join(folder, 'docx'), { recursive: true })
  // Nothing may reach the screen or the programs of whoever runs the tests.
  const fake = join(folder, 'fake')
  mkdirSync(fake)
  for (const command of ['zenity', 'xdg-open', 'wl-paste', 'xclip']) {
    writeFileSync(join(fake, command), `#!/bin/sh\necho "${command} $*" >> "${folder}/called"\nexit 1\n`)
    chmodSync(join(fake, command), 0o755)
  }
  const { DISPLAY, WAYLAND_DISPLAY, ...rest } = process.env
  const env = { ...rest, PATH: windows ? process.env.PATH : `${fake}:${process.env.PATH}`, MOMARK_USER_DATA: join(folder, 'data'), MOMARK_DARK: '0' }
  writeFileSync(join(folder, 'steps'), `wait 20\n${steps.replaceAll('{}', folder)}\ntext ${folder}/text\n`)
  const documents = (open ?? Object.keys(start).filter((path) => path === 'a.md')).map((path) => join(folder, path))
  // New files have the ends of line of the computer.
  const bare = (text) => (windows && !name.includes('Windows') && !text.includes('\0') ? text.replaceAll('\r\n', '\n') : text)
  return new Promise((done) => {
    // The computers of GitHub with Windows draw without a graphics card, and some are much slower than others.
    execFile(program, ['--headless-daemon', '--script', join(folder, 'steps'), ...documents], { env, timeout: windows ? 180000 : 60000 }, (error, _, stderr) => {
      const problems = []
      const read = (path) => (existsSync(join(folder, path)) ? bare(readFileSync(join(folder, path), 'latin1')) : null)
      if (error) problems.push(`stopped: ${stderr.split('\n')[0] || error.message}`)
      const check = (what, found, wanted) => {
        const good = typeof wanted === 'function' ? found !== null && wanted(found) : loose ? tidy(found ?? '') === tidy(wanted) : found === wanted
        if (!good) problems.push(`${what}: ${JSON.stringify(found?.slice(0, 400))}\n    wanted ${JSON.stringify(wanted)}`)
      }
      if (text !== undefined) check('text', read('text'), text)
      for (const [path, wanted] of Object.entries(files)) check(path, read(path), wanted)
      if (called ? !called.test(read('called') ?? '') : read('called')) problems.push(`called ${read('called')}`)
      rmSync(folder, { recursive: true })
      done([name, problems])
    })
  })
}

const [shard, shards] = process.env.SHARD?.split('/').map(Number) ?? []
const queue = Object.entries(cases).filter(([name, { called }]) => name.includes(process.argv[2] ?? '') && !(windows && called))
  .filter((_, i) => i % (shards ?? 1) === (shard ?? 1) - 1)
let failed = 0
await Promise.all(
  Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, problems] = await play(...next)
      if (problems.length) failed++
      console.log(problems.length ? `FAILED ${name}\n  ${problems.join('\n  ')}` : `ok ${name}`)
    }
  }),
)
process.exitCode = failed ? 1 : 0
