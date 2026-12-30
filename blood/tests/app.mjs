// Plays keys and clicks on the program, without a window, and looks at what is left in the files.
// Run with: node tests/app.mjs [part of a name]   (after ./build.sh)
import { execFile } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const program = fileURLToPath(new URL('../out/momark', import.meta.url))
const testdata = fileURLToPath(new URL('../testdata/', import.meta.url))

/** `files` to start from, `steps` to play ({} is the folder), what the text or the files must be. */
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
  'both views share the cursor': { start: { 'a.md': '# T\n\nuno **due** tre\n' }, steps: 'key Ctrl+End\nkey Ctrl+/\ntype !\nkey Ctrl+/\ntype ?', text: '# T\n\nuno **due** tre!?\n' },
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
  'a chapter opens in a tab and comes back': {
    start: { 'a.md': 'uno\n\n!include [Cap](c.md)\n', 'c.md': '## Cap\n' },
    steps: 'click 600 250\nwait 30\nkey Ctrl+End\ntype itolo\nkey Ctrl+s Ctrl+w\nwait 30\ndo export\nchosen {}/tutto.md',
    files: { 'c.md': '## Capitolo\n', 'tutto.md': 'uno\n\n## Capitolo\n' },
  },
  'find goes through the matches': { start: { 'a.md': 'uno due uno\n' }, steps: 'key Ctrl+f\nwait 30\ntype uno\nkey Enter\nkey Escape\nwait 30\ntype X', text: 'uno due X\n' },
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
  'a picture is moved and resized with the mouse': {
    start: { 'a.md': '![p](p.svg)\n\nuno\n\ndue\n', 'p.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100"/></svg>' },
    // Slowly, as the window is drawn again at each step.
    steps: 'wait 30\nmove 400 200\nwait 20\ndown 400 200\nwait 20\nmove 400 230\nwait 20\nmove 400 700\nwait 20\nup 400 700\nwait 30\nmove 548 340\nwait 20\ndown 548 340\nwait 20\nmove 498 340\nwait 20\nup 498 340',
    text: 'uno\n\ndue\n\n<img src="p.svg" alt="p" width="150">\n',
  },
  'a picture of the window': { start: { 'a.md': '# T\n' }, steps: 'do settings\nshot {}/shot.png', files: { 'shot.png': (text) => text.length > 5000 } },
}

const tidy = (text) => text.replace(/ +/g, ' ')

function play(name, { start = {}, open, steps, text, files = {}, loose }) {
  const folder = mkdtempSync(join(tmpdir(), 'momark-test-'))
  for (const [path, content] of Object.entries(start)) writeFileSync(join(folder, path), content)
  cpSync(join(testdata, 'docx'), join(folder, 'docx'), { recursive: true })
  // Nothing may reach the screen or the programs of whoever runs the tests.
  const fake = join(folder, 'fake')
  mkdirSync(fake)
  for (const command of ['zenity', 'xdg-open', 'wl-paste', 'xclip']) {
    writeFileSync(join(fake, command), `#!/bin/sh\necho "${command}" >> "${folder}/called"\nexit 1\n`)
    chmodSync(join(fake, command), 0o755)
  }
  const { DISPLAY, WAYLAND_DISPLAY, ...rest } = process.env
  const env = { ...rest, PATH: `${fake}:${process.env.PATH}`, MOMARK_USER_DATA: join(folder, 'data'), MOMARK_DARK: '0' }
  writeFileSync(join(folder, 'steps'), `wait 20\n${steps.replaceAll('{}', folder)}\ntext ${folder}/text\n`)
  const documents = (open ?? Object.keys(start).filter((path) => path === 'a.md')).map((path) => join(folder, path))
  return new Promise((done) => {
    execFile(program, ['--headless-daemon', '--script', join(folder, 'steps'), ...documents], { env, timeout: 20000 }, (error, _, stderr) => {
      const problems = []
      const read = (path) => (existsSync(join(folder, path)) ? readFileSync(join(folder, path), 'latin1') : null)
      if (error) problems.push(`stopped: ${stderr.split('\n')[0] || error.message}`)
      const check = (what, found, wanted) => {
        const good = typeof wanted === 'function' ? found !== null && wanted(found) : loose ? tidy(found ?? '') === tidy(wanted) : found === wanted
        if (!good) problems.push(`${what}: ${JSON.stringify(found?.slice(0, 400))}\n    wanted ${JSON.stringify(wanted)}`)
      }
      if (text !== undefined) check('text', read('text'), text)
      for (const [path, wanted] of Object.entries(files)) check(path, read(path), wanted)
      if (read('called')) problems.push(`called ${read('called')}`)
      rmSync(folder, { recursive: true })
      done([name, problems])
    })
  })
}

const queue = Object.entries(cases).filter(([name]) => name.includes(process.argv[2] ?? ''))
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
