/**
 * Line breaking for justified text, after Knuth and Plass ("Breaking paragraphs
 * into lines", 1981), as in TeX: rather than filling one line after the other,
 * it finds the breaks that give the most even spaces in the whole paragraph.
 */

/** A piece of text that cannot be broken. */
export interface Box {
  width: number
  /** What is after it: a space, a place to hyphenate, one to break without a mark, or none of them. */
  after: 'space' | 'hyphen' | 'break' | null
  /** Width of the space, or of the hyphen that a break would add. */
  extra: number
}

/** How much a space may grow before it looks bad, as a part of its width. */
const STRETCH = 0.6
const WORST = 30
/** As bad as spaces that grow by about two thirds. */
const HYPHEN_PENALTY = 170
const CONSECUTIVE_HYPHENS = 60_000
/** A last line shorter than this part of the width looks lost. */
const SHORT_LAST_LINE = 0.12
const LOST_WORD = 2500
/** For lines that cannot be right, when a word is longer than the line. */
const HOPELESS = 1e9

/** Returns the boxes after which to break; the last one is not included. */
export function breakLines(boxes: Box[], width: number): number[] {
  const count = boxes.length
  // The best way to end a line before each box.
  const best = Array.from({ length: count + 1 }, () => ({ cost: Number.POSITIVE_INFINITY, from: -1 }))
  best[0] = { cost: 0, from: -1 }

  for (let start = 0; start < count; start++) {
    const { cost } = best[start]!
    if (cost === Number.POSITIVE_INFINITY) continue
    const afterHyphen = start > 0 && boxes[start - 1]!.after === 'hyphen'
    let natural = 0
    let spaceWidth = 0
    for (let end = start; end < count; end++) {
      const { width: own, after, extra } = boxes[end]!
      natural += own
      const isLast = end === count - 1
      const isHyphen = after === 'hyphen' && !isLast
      const full = natural + (isHyphen ? extra : 0)
      const fits = full <= width
      if (natural > width && end > start) break
      if (after !== null || isLast) {
        const line = !fits ? HOPELESS : isLast ? lastLine(full, width, afterHyphen) : demerits(width - full, spaceWidth)
        const hyphens = isHyphen ? HYPHEN_PENALTY ** 2 + (afterHyphen ? CONSECUTIVE_HYPHENS : 0) : 0
        const total = cost + line + hyphens
        if (total < best[end + 1]!.cost) best[end + 1] = { cost: total, from: start }
      }
      if (after === 'space') {
        natural += extra
        spaceWidth += extra
      }
    }
  }

  const breaks: number[] = []
  for (let at = best[count]!.from; at > 0; at = best[at]!.from) breaks.unshift(at - 1)
  return breaks
}

function demerits(slack: number, spaces: number) {
  // With no spaces to grow, all of the slack is a hole at the end.
  const ratio = spaces ? Math.min(slack / (spaces * STRETCH), WORST) : WORST
  return (1 + 100 * ratio ** 3) ** 2
}

const lastLine = (natural: number, width: number, afterHyphen: boolean) =>
  natural < width * SHORT_LAST_LINE ? LOST_WORD * (afterHyphen ? 5000 : 1) : 0

const COMMON_WORDS = {
  it: 'il la di che e è per una un del della dei con non sono si le gli da nel alla più anche come',
  en: 'the of and to in is that for it was with as on are be this by an not from or which at have',
  fr: 'le la les des et est une du dans que pour qui sur pas au plus par avec ce sont il nous vous',
  de: 'der die und das ist den von zu mit nicht ein eine im für auf dem des sich auch als es an werden',
  es: 'el la los las de y que en un una por con para es se del no al más como su lo pero este',
}
export type HyphenationLanguage = keyof typeof COMMON_WORDS

/** The language a text is most likely in, from its commonest words. */
export function guessLanguage(text: string): HyphenationLanguage | null {
  const counts = new Map<string, number>()
  for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) counts.set(word, (counts.get(word) ?? 0) + 1)
  let found: { language: HyphenationLanguage; score: number } | null = null
  for (const [language, words] of Object.entries(COMMON_WORDS)) {
    const score = words.split(' ').reduce((sum, word) => sum + (counts.get(word) ?? 0), 0)
    if (score > (found?.score ?? 0)) found = { language: language as HyphenationLanguage, score }
  }
  return found?.language ?? null
}
