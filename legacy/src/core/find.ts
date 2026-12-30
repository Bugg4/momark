/** Different ways to write the same character. */
const SAME: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-' }

/** Text without case, accents and typographic details, and where each character comes from. */
function fold(text: string): { folded: string; from: number[] } {
  let folded = ''
  const from: number[] = []
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    let plain = char
    if (/\s/.test(char)) plain = ' '
    else if (char > '\x7f') plain = SAME[char] ?? char.normalize('NFD').replace(/[\p{M}\u00ad]/gu, '')
    for (const piece of plain.toLowerCase()) {
      folded += piece
      for (let unit = 0; unit < piece.length; unit++) from.push(i)
    }
  }
  return { folded, from }
}

/** Start and end of each place where a text has some words, as in "perche" for "Perché". */
export function findAll(text: string, words: string): [start: number, end: number][] {
  const wanted = fold(words).folded
  if (!wanted) return []
  const { folded, from } = fold(text)
  const found: [number, number][] = []
  for (let at = folded.indexOf(wanted); at >= 0; at = folded.indexOf(wanted, at + wanted.length)) {
    const last = at + wanted.length
    // Accents written on their own go with the letter before them.
    found.push([from[at]!, last < from.length ? Math.max(from[last]!, from[last - 1]! + 1) : text.length])
  }
  return found
}
