// Puts Mermaid in one file, for the engine that draws the diagrams: see vendor/mermaid. tools/update.sh runs it.
import { copyFileSync } from 'node:fs'
import { build } from 'esbuild'

const to = (name) => new URL(`../vendor/mermaid/${name}`, import.meta.url).pathname
const made = await build({
  entryPoints: [new URL('mermaid-entry.js', import.meta.url).pathname], outfile: to('mermaid.js.inc'),
  bundle: true, minify: true, format: 'iife', target: 'es2023', legalComments: 'none', metafile: true, logLevel: 'warning', logOverride: { 'direct-eval': 'silent' },
})
copyFileSync(new URL('node_modules/mermaid/LICENSE', import.meta.url), to('LICENSE.mermaid'))
copyFileSync(new URL('node_modules/mermaid/THIRD_PARTY_NOTICES', import.meta.url), to('NOTICES.mermaid'))
console.log(Object.values(made.metafile.outputs)[0].bytes)
