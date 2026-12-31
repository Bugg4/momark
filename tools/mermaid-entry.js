// What runs in the engine of vendor/mermaid: text of a diagram in, SVG out. tools/mermaid.mjs puts it in one
// file with Mermaid.
import mermaid from 'mermaid'

const quiet = () => {}
globalThis.console ??= { log: quiet, info: quiet, debug: quiet, warn: quiet, error: quiet }
globalThis.setTimeout ??= (f) => { Promise.resolve().then(f); return 0 }
globalThis.clearTimeout ??= quiet

// First "1" for dark colours or "0" and the width of the page, then on a line the widths of the letters in the font
// of the program, "code regular bold" for a size of 1, then the diagram.
globalThis.draw = (input) => {
  globalThis.answer = ''
  const first = input.indexOf('\n')
  const second = input.indexOf('\n', first + 1)
  const [dark, room] = input.slice(0, first).split(' ')
  const letters = new Map()
  const numbers = input.slice(first + 1, second).split(' ')
  for (let i = 0; i + 2 < numbers.length; i += 3) letters.set(+numbers[i], [+numbers[i + 1], +numbers[i + 2]])
  const measurer = {
    id: `momark ${numbers.length} ${numbers[1]}`,
    width(text, font, style) {
      const bold = font.weight >= 600 || (style & 1) ? 1 : 0
      const size = style & 24 ? font.size / 1.2 : font.size
      let sum = 0
      for (const c of text) sum += (letters.get(c.codePointAt(0)) ?? [0.6, 0.62])[bold]
      return sum * size
    },
    metrics: (font) => ({ ascent: font.size * 0.905, descent: font.size * 0.212, lineHeight: font.size * 1.15 }),
  }
  const config = {
    theme: dark === '1' ? 'dark' : 'default', measurer, output: { cssVariables: false, dataAst: false },
    gantt: { useWidth: +room }, timeline: { useMaxWidth: true },
  }
  mermaid.render('d', input.slice(second + 1), { config }).then(
    (made) => { globalThis.answer = made.svg },
    (wrong) => { globalThis.answer = '!' + String(wrong?.message ?? wrong) },
  )
}
