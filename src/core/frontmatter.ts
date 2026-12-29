const FRONT_MATTER = /^---[ \t]*\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*(?:\n+|$)/

/** Split off YAML front matter, which would otherwise be read as a heading. */
export function splitFrontMatter(markdown: string): { frontMatter: string; body: string } {
  const match = FRONT_MATTER.exec(markdown)
  // A document may legitimately start with a horizontal rule: require a "key:" line.
  if (!match || !/^[\w-]+[ \t]*:/m.test(match[0])) return { frontMatter: '', body: markdown }
  return { frontMatter: match[0], body: markdown.slice(match[0].length) }
}
