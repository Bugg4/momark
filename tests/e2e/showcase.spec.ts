import { cp, readFile } from 'node:fs/promises'
import { expect, test } from './helpers'

test.use({ open: null })

test('the showcase document shows every feature and survives an edit', async ({ momark }) => {
  const { app, page } = momark
  await cp('examples', momark.dir, { recursive: true })
  const opened = app.waitForEvent('window')
  await momark.onOpenDialog('prova.md')
  await page.keyboard.type('x') // Otherwise the empty window is used.
  await page.getByRole('button', { name: 'Open…' }).click()
  const doc = await opened
  await expect(doc.locator('.chapter-message.error')).toHaveText(['File not found: capitoli/non-esiste.md'])
  await expect(doc.locator('.toc-panel li')).toContainText(['Documento di prova', 'Secondo capitolo'])
  await expect(doc.locator('.toc-panel')).not.toContainText('escluso')
  await expect(doc.locator('.document [data-omitted]')).toHaveCount(1)
  await expect
    .poll(() => doc.locator('.document .image img').first().evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(640)

  await doc.locator('.document').focus()
  await doc.keyboard.press('Control+Home')
  await doc.keyboard.type('!')
  await momark.command('save', doc)
  const original = await readFile('examples/prova.md', 'utf8')
  await expect
    .poll(() => momark.read('prova.md'))
    .toBe(original.replace('# Documento di prova', '# !Documento di prova'))
})
