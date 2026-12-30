import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cell, docx, paragraph as p, picture, run, table } from '../docx'
import { activeTab, type App, expect, tabs, test } from './helpers'

const WORD = await docx(
  p('Uno', { style: 'Titolo1', list: [2] }),
  p(`${run('Ciao ')}${run('mondo', '<w:b/>')}`),
  p(`${picture(100, 50, 'Foto')}`),
  p('Due', { style: 'Titolo1', list: [2] }),
  table([cell('a'), cell('b')], [cell(p('x') + p('y')), cell(p('z', { align: 'right' }))]),
  p('Tre', { style: 'Titolo1', list: [2] }),
)
test.use({ files: { 'Tesi.docx': WORD, 'broken.docx': 'no', 'images/Tesi-1.png': 'mine' } })

const messages = ({ app }: App) =>
  app.evaluate(({ dialog }) => {
    const shown = ((globalThis as { shown?: string[] }).shown = [] as string[])
    dialog.showErrorBox = (title) => void shown.push(title)
  })
const shown = ({ app }: App) => app.evaluate(() => (globalThis as { shown?: string[] }).shown)

test('a Word document is converted, saved with its pictures, and opened', async ({ momark }) => {
  const { page, dir } = momark
  await momark.onOpenDialog('Tesi.docx')
  await momark.onSaveDialog('Tesi.md')
  await page.getByRole('button', { name: 'Open…' }).click()
  await expect(activeTab(page)).toHaveText('Tesi.md')
  await expect(tabs(page)).toHaveCount(1)
  await expect(page.locator('.toc-panel li')).toHaveText(['1. Uno', '2. Due', '3. Tre'])
  await expect
    .poll(() => page.locator('.document .image img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1)
  await expect(page.locator('.document .image img')).toHaveCSS('width', '100px')
  // Lines in a cell are kept, also after editing the table.
  await expect(page.locator('.document td').first().locator('br')).toHaveCount(1)
  await page.locator('.document td').last().click()
  await page.keyboard.press('End')
  await page.keyboard.type('!')
  await momark.command('save')
  await expect.poll(() => momark.read('Tesi.md')).toContain('| x<br>y |')

  const text = await momark.read('Tesi.md')
  expect(text).toContain('momark:\n  font: Calibri\n  heading-numbering: 1.2.3\n')
  expect(text).toContain('Ciao **mondo**')
  // The file that was already there is not touched.
  expect(text).toContain('<img src="images/Tesi-2.png" alt="Foto" width="100">')
  expect(await momark.read('images/Tesi-1.png')).toBe('mine')
  expect(await readFile(join(dir, 'Tesi.docx'))).toEqual(WORD)
})

test('a file that cannot be read says so', async ({ momark }) => {
  const { page } = momark
  await messages(momark)
  await momark.onOpenDialog('broken.docx')
  await page.getByRole('button', { name: 'Open…' }).click()
  await expect.poll(() => shown(momark)).toEqual(['“broken.docx” could not be converted'])
  await expect(activeTab(page)).toHaveText('Untitled')
})

test.describe('headings without a number', () => {
  test.use({
    open: 'a.md',
    files: { 'a.md': '---\nmomark:\n  heading-numbering: 1.2.3\n---\n\n# Preface\n\n# One\n' },
  })
  test('are chosen with the right mouse button', async ({ momark }) => {
    const { app, page } = momark
    await expect(page.locator('.toc-panel li')).toHaveText(['1. Preface', '2. One'])
    await app.evaluate(({ Menu }) => {
      Menu.buildFromTemplate = ((items: { label?: string; click?: () => void }[]) => ({
        popup: () => items.find(({ label }) => label === 'Without a number')?.click?.(),
      })) as never
    })
    await page.locator('.document h1').first().click({ button: 'right' })
    await expect(page.locator('.toc-panel li')).toHaveText(['Preface', '1. One'])
    await momark.command('save')
    await expect.poll(() => momark.read('a.md')).toContain('\n\n<!-- momark: no number -->\n# Preface\n\n# One\n')
    await page.reload()
    await expect(page.locator('.toc-panel li')).toHaveText(['Preface', '1. One'])
  })
})
