// The dictionaries of the spell checker, in assets/dictionaries: they are in the format of Hunspell, as they come,
// each with its licence. They stay files next to the program, never part of it: the Italian one is under the GPL.
//   node dictionaries.mjs          English, from the packages of tools/package.json
//   node dictionaries.mjs latest   also Italian, from LibreOffice: it is in no package that is up to date
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const out = new URL('../assets/dictionaries/', import.meta.url)
mkdirSync(out, { recursive: true })
const save = (name, text) => writeFileSync(new URL(name, out), text)

// American and British English are nearly the same words, with the same rules: one dictionary has both.
const require = createRequire(import.meta.url)
const read = (name, file) => readFileSync(join(dirname(require.resolve(name)), file), 'utf8')
const [us, gb] = ['dictionary-en', 'dictionary-en-gb']
if (read(us, 'index.aff') !== read(gb, 'index.aff')) throw new Error('The rules of American and British English are not the same any more')
const words = new Set([us, gb].flatMap((name) => read(name, 'index.dic').split('\n').slice(1)).filter(Boolean))
save('en.aff', read(us, 'index.aff'))
save('en.dic', `${words.size}\n${[...words].join('\n')}\n`)
save('en.txt', read(us, 'license'))

if (process.argv[2] === 'latest') {
  const from = 'https://raw.githubusercontent.com/LibreOffice/dictionaries/master/it_IT/'
  for (const [file, name] of [['it_IT.aff', 'it.aff'], ['it_IT.dic', 'it.dic'], ['README_it_IT.txt', 'it.txt']]) {
    const answer = await fetch(from + file)
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`)
    save(name, await answer.text())
  }
}
