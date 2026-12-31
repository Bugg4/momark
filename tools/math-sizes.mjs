// What the real KaTeX makes of the formulas in testdata/math.txt: height, depth and width in ems, for
// src/math/math_tests.blood. tools/update.sh runs it.
import { readFileSync, writeFileSync } from 'node:fs'
import katex from 'katex'

const root = new URL('../', import.meta.url)
const file = new URL('testdata/math.txt', root)
const out = readFileSync(file, 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => {
  const formula = line.split('\t')[0]
  const tree = katex.__renderToHTMLTree(formula, { displayMode: true, throwOnError: true, strict: false })
  const bases = []
  const find = (node) => { if (node.classes?.includes('katex-base')) bases.push(node); else node.children?.forEach(find) }
  find(tree)
  const most = (what) => Math.max(...bases.map((b) => b[what])).toFixed(3)
  return `${formula}\t${most('height')}\t${most('depth')}`
})
writeFileSync(file, `# Formulas, with their height and depth by KaTeX (tools/math-sizes.mjs writes them).\n${out.join('\n')}\n`)
console.log(out.length)
