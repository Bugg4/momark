// The symbols, macros and measures of letters of KaTeX (MIT), for src/math. tools/update.sh runs it.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'

const katex = new URL('node_modules/katex/', import.meta.url)
const root = new URL('../', import.meta.url)
// Its tables are not among what it exports.
async function table(name) {
  const { outputFiles } = await build({ entryPoints: [new URL(`src/${name}`, katex).pathname], bundle: true, write: false, format: 'esm' })
  return (await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)).default
}
const metrics = await table('fontMetricsData.js')
const symbols = await table('symbols.ts')

// The number of each is that of `Face` in src/math/fonts.blood.
const FACES = ['Main-Regular', 'Main-Italic', 'Main-Bold', 'Main-BoldItalic', 'Math-Italic', 'Math-BoldItalic', 'AMS-Regular',
  'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'Caligraphic-Regular', 'Fraktur-Regular',
  'SansSerif-Regular', 'SansSerif-Bold', 'SansSerif-Italic', 'Script-Regular', 'Typewriter-Regular']
const quote = (text) => `"${text.replace(/[\\"]/g, '\\$&').replace(/\$/g, '$$$$').replace(/\n/g, '\\n')}"`
const lines = (name, note, list) => `\n/// ${note}\npub const ${name}: str = ${quote(list.join('\n'))}\n`

// How wide letters are is in the fonts: in the table of KaTeX some are not right, as it leaves that to the browser.
function widths(face) {
  const file = readFileSync(new URL(`dist/fonts/KaTeX_${face}.ttf`, katex))
  const tables = {}
  for (let i = 0; i < file.readUInt16BE(4); i++) tables[file.toString('latin1', 12 + i * 16, 16 + i * 16)] = file.readUInt32BE(12 + i * 16 + 8)
  const em = file.readUInt16BE(tables.head + 18)
  const count = file.readUInt16BE(tables.hhea + 34)
  const found = {}
  for (let i = 0; i < file.readUInt16BE(tables.cmap + 2); i++) {
    const at = tables.cmap + file.readUInt32BE(tables.cmap + 4 + i * 8 + 4)
    if (file.readUInt16BE(at) !== 4) continue
    const n = file.readUInt16BE(at + 6)
    for (let k = 0; k < n; k += 2) {
      const [end, start] = [file.readUInt16BE(at + 14 + k), file.readUInt16BE(at + 16 + n + k)]
      const [delta, offset] = [file.readUInt16BE(at + 16 + 2 * n + k), file.readUInt16BE(at + 16 + 3 * n + k)]
      for (let code = start; code <= end && code !== 0xffff; code++) {
        const glyph = offset ? file.readUInt16BE(at + 16 + 3 * n + k + offset + (code - start) * 2) : code + delta
        found[code] = Math.round((file.readUInt16BE(tables.hmtx + Math.min(glyph & 0xffff, count - 1) * 4) * 1000) / em)
      }
    }
  }
  return found
}
const letters = FACES.flatMap((face, n) => {
  const real = widths(face)
  return Object.entries(metrics[face]).filter(([code]) => code in real).map(([code, m]) => [n, code, ...m.slice(0, 4).map((x) => Math.round(x * 1000)), real[code]].join(' '))
})
const GROUPS = { mathord: 'i', textord: 'o', bin: 'b', rel: 'r', open: '(', close: ')', punct: 'p', inner: 'n', 'op-token': 'O', 'accent-token': 'a', spacing: 's' }
const signs = []
for (const mode of ['math', 'text']) {
  for (const [name, { font, group, replace }] of Object.entries(symbols[mode])) {
    if (!GROUPS[group]) throw new Error(group)
    if (/\s/.test(name)) continue
    signs.push([mode[0], name, GROUPS[group], font === 'ams' ? 'a' : 'm', (replace ?? name).codePointAt(0)].join(' '))
  }
}
// Only those that are plain text: the others are in src/math/macros.blood.
const macros = [...readFileSync(new URL('src/macros.ts', katex), 'utf8').matchAll(/^defineMacro\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'),\s*((?:(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(?:\s*\+\s*)?)+)\s*\);/gm)]
  .map(([, name, body]) => [Function(`return ${name}`)(), Function(`return ${body}`)()])
  .filter(([, body]) => !/\\(relax|expandafter|let|global|futurelet)/.test(body))
  .map(([name, body]) => `${name} ${body.replace(/\s*\n\s*/g, ' ')}`)

writeFileSync(new URL('src/generated/math.blood', root), `/// Made by tools/math.mjs: do not edit. From KaTeX, copyright (c) 2013-2020 Khan Academy and other contributors (MIT).
namespace momark
${lines('MATH_LETTERS', 'Face, letter, then in thousandths: depth, height, slant, place of an accent, width.', letters)}${
  lines('MATH_SIGNS', 'Mode, name, kind, font, letter.', signs)}${lines('MATH_MACROS', 'Name, and what it stands for.', macros)}`)

mkdirSync(new URL('assets/math/', root), { recursive: true })
for (const face of FACES) copyFileSync(new URL(`dist/fonts/KaTeX_${face}.ttf`, katex), new URL(`assets/math/KaTeX_${face}.ttf`, root))
copyFileSync(new URL('LICENSE', katex), new URL('assets/math/LICENSE', root))
console.log(letters.length, 'letters,', signs.length, 'signs,', macros.length, 'macros')
