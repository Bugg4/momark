// Writes src/generated/: Blood cannot embed files, so the hyphenation patterns and the icons
// that the other version takes from npm become source. Run it with `node tools/generate.mjs`.
import { createRequire } from 'node:module'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'

const root = new URL('../legacy/', import.meta.url)
const out = new URL('../src/generated/', import.meta.url)
const require = createRequire(new URL('package.json', root))
const NOTE = '// Written by tools/generate.mjs: do not edit.\n'

// Patterns, one on each line: the letters, a space, and the weight of each place between them.
const LANGUAGES = { it: 'it', en: 'en-us', fr: 'fr', de: 'de-1996', es: 'es' }
let patterns = `${NOTE}// From the npm package "hyphen" (ISC licence, (c) Yevhen Tiurin), which has them from TeX.\nnamespace momark\n`
for (const [language, file] of Object.entries(LANGUAGES)) {
  const [levels, trie] = require(`hyphen/patterns/${file}.js`)
  const lines = []
  const walk = (node, letters) => {
    for (const [letter, value] of Object.entries(node)) {
      const [inner, index] = Array.isArray(value) ? value : typeof value === 'number' ? [{}, value] : [value, -1]
      if (index >= 0) lines.push(`${letters + letter} ${levels[index].join('')}`)
      walk(inner, letters + letter)
    }
  }
  walk(trie, '')
  patterns += `\npub const PATTERNS_${language.toUpperCase()}: str = r#"${lines.join('\n')}"#\n`
}
writeFileSync(new URL('patterns.blood', out), patterns)

const ICONS = `file-plus folder-open save undo-2 redo-2 bold italic underline strikethrough code list list-ordered
list-checks quote square-code link image table minus table-of-contents file-input search settings text-align-start
text-align-center text-align-end move-horizontal wrap-text trash-2 x plus check chevron-down chevron-right chevron-up
file-text file-x panel-left-close panel-left-open panel-right-close panel-right-open type mouse-pointer-2 move-up-right circle highlighter crop rotate-ccw maximize app-window info lightbulb
message-square-warning triangle-alert octagon-alert`.split(/\s+/)
const path = (d) => ['path', { d }]
const cells = (rows) => ['rect', { x: '3', y: '3', width: rows ? '18' : '10', height: rows ? '10' : '18', rx: '1' }]
// Not in Lucide, see src/renderer/components/table-icons.ts.
const OWN = {
  'add-row': [cells(true), path('M3 8h18'), path('M9 19h6'), path('M12 16v6')],
  'delete-row': [cells(true), path('M3 8h18'), path('m9.75 16.75 4.5 4.5'), path('m14.25 16.75-4.5 4.5')],
  'add-column': [cells(false), path('M8 3v18'), path('M16 12h6'), path('M19 9v6')],
  'delete-column': [cells(false), path('M8 3v18'), path('m16.75 9.75 4.5 4.5'), path('m21.25 9.75-4.5 4.5')],
}
async function shapes(name) {
  if (OWN[name]) return OWN[name]
  const file = new URL(`node_modules/lucide-react/dist/esm/icons/${name}.mjs`, root)
  // An old name only points to the module of the new one.
  const alias = /export \{ default \} from '\.\/(.+?)\.mjs'/.exec(readFileSync(file, 'utf8'))
  return alias ? shapes(alias[1]) : (await import(file)).__iconData.node
}
let icons = `${NOTE}// From Lucide (ISC licence, (c) Lucide Icons and Contributors).\nnamespace momark\n\n`
const names = [...ICONS, ...Object.keys(OWN)]
icons += `@derive(Copy, Eq, Hash)\npub enum Icon {\n${names.map((n) => `    ${pascal(n)}`).join('\n')}\n}\n\n`
icons += `pub const ICONS: [Icon; ${names.length}] = [\n${names.map((n) => `    .${pascal(n)}`).join('\n')}\n]\n\n`
icons += 'pub fn Icon.shapes(icon: Icon) -> str {\n    match icon {\n'
for (const name of names) {
  const tags = (await shapes(name)).map(([tag, { key, ...attributes }]) =>
    `<${tag} ${Object.entries(attributes).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
  icons += `        .${pascal(name)} => r#"${tags.join('')}"#\n`
}
icons += '    }\n}\n'
writeFileSync(new URL('icons.blood', out), icons)
function pascal(name) {
  return name.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join('')
}

// The words of the interface, from the other version.
const { translator } = await import(new URL('src/shared/i18n.ts', root))
const source = readFileSync(new URL('src/shared/i18n.ts', root), 'utf8')
const english = source.slice(source.indexOf('const en = {'), source.indexOf('export type Messages'))
const NOT_HERE = `terminalResize dropFailed languageChanged addToDictionary documentFiles markdownFiles formatWord images
allFiles textStyle tocHint importHint viewHint expand collapse loading sourceOnly`.split(/\s+/)
const keys = [...english.matchAll(/^  (\w+):/gm)].map((match) => match[1]).filter((key) => !NOT_HERE.includes(key))
// What only this version has: English, Italian.
const OWN_WORDS = {
  quoteHint: ['Quote or callout', 'Citazione o riquadro'],
  calloutNote: ['Note', 'Nota'],
  calloutTip: ['Tip', 'Suggerimento'],
  calloutImportant: ['Important', 'Importante'],
  calloutWarning: ['Warning', 'Avviso'],
  calloutCaution: ['Caution', 'Attenzione'],
  zen: ['Zen mode', 'Modalità zen'],
  places: ['Go to a document or title…', 'Vai a un documento o titolo…'],
  placesHint: ['Search documents and titles (@ for titles only)', 'Cerca documenti e titoli (@ solo i titoli)'],
  groupOpen: ['Open', 'Aperti'],
  groupFolder: ['Folder', 'Cartella'],
  groupTitle: ['Title', 'Titolo'],
  palette: ['Command bar…', 'Barra dei comandi…'],
  paletteKey: ['Ctrl+Space', 'Ctrl+Spazio'],
  paletteHint: ['Search a command', 'Cerca un comando'],
  paletteFont: ['Search a font', 'Cerca un carattere'],
  paletteNone: ['No command like this.', 'Nessun comando così.'],
  groupText: ['Text', 'Testo'],
  groupParagraph: ['Paragraph', 'Paragrafo'],
  groupInsert: ['Insert', 'Inserisci'],
  groupChapter: ['Chapter', 'Capitolo'],
  groupRecent: ['Recent', 'Recenti'],
  tabRight: ['Move tab right', 'Sposta la scheda a destra'],
  tabLeft: ['Move tab left', 'Sposta la scheda a sinistra'],
  fontMenu: ['Font…', 'Carattere…'],
  calloutOf: ['Callout', 'Riquadro'],
  split: ['Move to a separate file…', 'Separa in un file…'],
  splitTitle: ['Name of the new file', 'Nome del nuovo file'],
  splitHint: ['It goes next to “{name}”, which will import it.', 'Va accanto a “{name}”, che lo importerà.'],
  splitWrong: ['There is already a file with this name, or files cannot have it.', 'Esiste già un file con questo nome, oppure il nome non è valido.'],
  drawOn: ['Edit image…', 'Modifica immagine…'],
  drawHint: ['Double-click to edit it', 'Doppio clic per modificarla'],
  drawChoose: ['Select and move', 'Seleziona e sposta'],
  drawArrow: ['Arrow', 'Freccia'],
  drawCircle: ['Circle', 'Cerchio'],
  drawHighlight: ['Highlighter', 'Evidenziatore'],
  drawWords: ['Text', 'Testo'],
  drawCrop: ['Crop', 'Ritaglia'],
  drawUncrop: ['Remove the crop', 'Togli il ritaglio'],
  imageShow: ['Show in folder', 'Mostra nella cartella'],
  drawColor: ['Colour', 'Colore'],
  drawThick: ['Thickness', 'Spessore'],
  drawDelete: ['Delete', 'Elimina'],
  drawWhole: ['Show all of it', 'Mostra tutta'],
  drawDone: ['Done', 'Fatto'],
  drawFixed: ['This drawing was made by another program: it can only be looked at.', 'Questo disegno è di un altro programma: si può solo guardare.'],
  photoTitle: ['“{name}” has changed, and has another shape', '“{name}” è cambiata, e ha un\'altra forma'],
  photoDetail: ['With the new one, what you drew may end up in the wrong place.', 'Con quella nuova, i disegni potrebbero finire nel posto sbagliato.'],
  photoTake: ['Use the new one', 'Usa quella nuova'],
  photoKeep: ['Keep the old one', 'Tieni quella di prima'],
  settingsHeadings: ['Headings', 'Titoli'],
  caseLevel: ['Capital letters of', 'Maiuscole di'],
  caseLevelHint: ['Each level of headings has its own choice.', 'Ogni livello di titolo ha la sua scelta.'],
  casing: ['Written in', 'Scritto in'],
  casingHint: ['Chapters included. The text stays as it was typed.', 'Capitoli compresi. Il testo resta come è stato scritto.'],
  casingNone: ['As typed', 'Come è scritto'],
  casingUpper: ['ALL CAPITALS', 'TUTTO MAIUSCOLO'],
  casingLower: ['all lowercase', 'tutto minuscolo'],
  casingFirst: ['Only the first letter', 'Solo la prima lettera'],
  casingTitle: ['Each Word of a Title', 'Ogni Parola del Titolo'],
  calloutChange: ['Click to change the kind of callout', 'Clicca per cambiare il tipo di riquadro'],
}
keys.push(...Object.keys(OWN_WORDS))
const enumName = (key) => key.split('_').map((part) => part[0].toUpperCase() + part.slice(1)).join('')
const quote = (text) => `"${text.replace(/[\\"]/g, '\\$&').replace(/\$/g, '$$$$')}"`
let messages = `${NOTE}namespace momark\n\n@derive(Copy, Eq, Hash)\npub enum Say {\n${keys.map((k) => `    ${enumName(k)}`).join('\n')}\n}\n`
for (const locale of ['en', 'it']) {
  // Names that are not given stay in the text, to be filled in later.
  const t = translator(locale)
  const text = (key) => OWN_WORDS[key]?.[locale === 'it' ? 1 : 0] ?? t(key, new Proxy({}, { get: (_, name) => `{${String(name)}}` }))
  messages += `\npub fn say_${locale}(what: Say) -> str {\n    match what {\n${keys.map((k) => `        .${enumName(k)} => ${quote(text(k))}`).join('\n')}\n    }\n}\n`
}
writeFileSync(new URL('messages.blood', out), messages)

// What the letters of the old fonts made of drawings are; mammoth, the Word library of the other version, brings them.
const words = createRequire(realpathSync(require.resolve('mammoth')))
const tables = words('dingbat-to-unicode/dist/dingbats.js').default
const licence = readFileSync(words.resolve('dingbat-to-unicode/dist/dingbats.js').replace(/dist.dingbats\.js$/, 'LICENSE'), 'utf8')
let dingbats = `${NOTE}///\n/// The tables are from dingbat-to-unicode:\n${licence.trim().split('\n').map((line) => `/// ${line}`.trimEnd()).join('\n')}\nnamespace momark\n\n/// 0 if it is not known.\npub fn dingbat(font: str, code: u64) -> u32 {\n    if code < 32 || code > 255 { return 0 }\n    match font {\n`
const fonts = Object.keys(tables)
for (const [i, name] of fonts.entries()) dingbats += `        ${quote(name)} => FONT_${i}[code - 32]\n`
dingbats += '        _ => 0\n    }\n}\n'
for (const [i, name] of fonts.entries()) dingbats += `priv const FONT_${i}: [u32; 224] = [${Array.from({ length: 224 }, (_, code) => tables[name][code + 32] ?? 0).join(', ')}]\n`
writeFileSync(new URL('dingbats.blood', out), dingbats)
