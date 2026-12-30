import { activeTab, current, expect, tabs, test } from './helpers'

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const MAIN = '# Libro\n\n[toc]\n\n!include [Uno](ch/1.md)\n\n!include [Manca](ch/no.md)\n'
const files = {
  'main.md': MAIN,
  'ch/1.md': '## Capitolo uno\n\nTesto uno.\n\n![p](img/p.png)\n\n!include [Due](2.md)\n\n!include [Libro](../main.md)\n',
  'ch/2.md': '### Sezione due\n\nTesto due.\n',
  'ch/img/p.png': PIXEL,
}

test.describe('main document', () => {
  test.use({ open: 'main.md', files })

  test('shows chapters in place while the source keeps only references', async ({ momark }) => {
    const { page } = momark
    await expect(page.locator('.chapter').first()).toContainText('Testo uno.')
    await expect(page.locator('.chapter').first()).toContainText('Testo due.')
    await expect(page.getByText('This file imports itself')).toBeVisible()
    await expect(page.getByText('File not found: ch/no.md')).toBeVisible()
    await expect
      .poll(() => page.locator('.chapter img').evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(1)
    await expect(page.locator('.toc li')).toHaveText(['Libro', 'Capitolo uno', 'Sezione due'])

    await page.getByRole('button', { name: 'Source' }).click()
    await expect(page.locator('.cm-content')).toContainText('!include [Uno](ch/1.md)')
    await expect(page.locator('.cm-content')).not.toContainText('Testo uno')
  })

  test('the contents follow the headings', async ({ momark }) => {
    const { page } = momark
    await expect(page.locator('.toc li')).toHaveCount(3)
    await page.locator('h1').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' nuovo')
    await expect(page.locator('.toc li').first()).toHaveText('Libro nuovo')
    await momark.command('save')
    await expect.poll(() => momark.read('main.md')).toBe(MAIN.replace('# Libro', '# Libro nuovo'))
  })

  test('editing a chapter in its own tab updates the main document', async ({ momark }) => {
    const { page } = momark
    await page.getByRole('button', { name: 'Edit chapter' }).first().click()
    await expect(activeTab(page)).toHaveText('1.md')
    await current(page).locator('.document').getByText('Testo uno.').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' Aggiunta.')
    await momark.command('save')
    await page.keyboard.press('Control+w')
    await expect(activeTab(page)).toHaveText('main.md')
    await expect(page.locator('.chapter').first()).toContainText('Testo uno. Aggiunta.')
    expect(await momark.read('main.md')).toBe(MAIN)
  })

  test('clicking a chapter opens it, or the one inside it, next to the document', async ({ momark }) => {
    const { page } = momark
    await page.getByText('Testo due.').click()
    await expect(tabs(page)).toHaveText(['main.md', '2.md'])
    await expect(activeTab(page)).toHaveText('2.md')
    await expect(current(page).locator('.document')).toContainText('Testo due.')
    await page.keyboard.press('Control+w')

    // Back in the main document, typing must not replace the chapter.
    await expect(activeTab(page)).toHaveText('main.md')
    await expect(page.locator('.document')).toBeFocused()
    await page.keyboard.type('x')
    await expect(page.locator('.document > .chapter')).toHaveCount(2)
    await momark.command('undo')

    // Selecting text to copy is not a click. A double click opens it once.
    const text = (await page.getByText('Testo uno.').boundingBox())!
    await page.mouse.move(text.x + 2, text.y + 10)
    await page.mouse.down()
    await page.mouse.move(text.x + 60, text.y + 10)
    await page.mouse.up()
    await page.waitForTimeout(200)
    await expect(tabs(page)).toHaveCount(1)
    await page.getByText('Testo uno.').dblclick()
    await expect(activeTab(page)).toHaveText('1.md')
    await page.waitForTimeout(200)
    await expect(tabs(page)).toHaveText(['main.md', '1.md'])
  })

  test('changes made by other programs are picked up', async ({ momark }) => {
    const { page } = momark
    await expect(page.locator('.chapter').first()).toContainText('Testo due.')
    await momark.write('ch/2.md', '### Sezione due\n\nCambiato.\n')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.locator('.chapter').first()).toContainText('Cambiato.')
    await momark.write('main.md', '# Altro\n')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.locator('h1')).toHaveText('Altro')
  })

  test('exports one standard file', async ({ momark }) => {
    await momark.onSaveDialog('all.md')
    await momark.onMessageBox(0)
    await momark.command('export')
    await expect.poll(() => momark.read('all.md').catch(() => '')).toContain('### Sezione due')
    const text = await momark.read('all.md')
    expect(text).not.toContain('!include')
    expect(text).toContain('  - [Capitolo uno](#capitolo-uno)')
    expect(text).toContain('![p](ch/img/p.png)')
  })

  test('save as in another folder keeps the references working', async ({ momark }) => {
    const { page } = momark
    await momark.write('new/.keep', '')
    await momark.onSaveDialog('new/copy.md')
    await momark.command('saveAs')
    await expect.poll(() => momark.read('new/copy.md').catch(() => '')).toContain('!include [Uno](../ch/1.md)')
    await expect(page.locator('.chapter').first()).toContainText('Testo uno.')
  })

  test('does not overwrite changes made elsewhere without asking', async ({ momark }) => {
    const { page } = momark
    await page.locator('h1').click()
    await page.keyboard.type('X')
    await momark.write('main.md', 'altrove\n')
    await momark.onMessageBox(1)
    await momark.command('save')
    await page.waitForTimeout(300)
    expect(await momark.read('main.md')).toBe('altrove\n')
    await momark.onMessageBox(0)
    await momark.command('save')
    await expect.poll(() => momark.read('main.md')).toContain('Libro')
  })
})

test.describe('new document', () => {
  test.use({ files: { 'Capitolo 1.md': '# Primo\n', 'b.md': '# Secondo\n', 'foto (1).png': PIXEL } })

  test('import, contents and image buttons', async ({ momark }) => {
    const { page } = momark
    await momark.onMessageBox(0)
    await momark.onSaveDialog('libro.md')
    await page.keyboard.type('Intro')
    await page.getByRole('button', { name: 'Contents', exact: true }).click()
    await momark.onOpenDialog('Capitolo 1.md', 'b.md')
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(page.locator('.toc li')).toHaveText(['Primo', 'Secondo'])
    await page.keyboard.type('Fine ')
    await momark.onOpenDialog('foto (1).png')
    await page.getByRole('button', { name: 'Image' }).click()
    await expect(page.locator('.document .image img')).toHaveCount(1)
    await momark.command('save')
    await expect
      .poll(() => momark.read('libro.md'))
      .toBe(
        'Intro\n\n[toc]\n\n!include [Capitolo 1](Capitolo%201.md)\n\n!include [b](b.md)\n\nFine ![foto (1)](foto%20%281%29.png)\n',
      )
  })

  test('the same buttons work in the source', async ({ momark }) => {
    const { page } = momark
    await momark.onMessageBox(0)
    await momark.onSaveDialog('libro.md')
    await page.getByRole('button', { name: 'Source' }).click()
    await page.locator('.cm-content').click()
    await page.keyboard.type('Intro')
    await page.getByRole('button', { name: 'Contents', exact: true }).click()
    await momark.onOpenDialog('b.md')
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await momark.command('save')
    await expect.poll(() => momark.read('libro.md')).toContain('Intro\n\n[toc]\n\n!include [b](b.md)')
    await page.getByRole('button', { name: 'Document', exact: true }).click()
    await expect(page.locator('.chapter')).toContainText('Secondo')
  })

  test('typing [toc] and pasting a picture', async ({ momark }) => {
    const { page } = momark
    await momark.onMessageBox(0)
    await momark.onSaveDialog('libro.md')
    await page.keyboard.type('[toc]')
    await expect(page.locator('.toc')).toHaveCount(1)
    await page.locator('.document').evaluate((element, base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const clipboardData = new DataTransfer()
      clipboardData.items.add(new File([bytes], 'x.png', { type: 'image/png' }))
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, PIXEL.toString('base64'))
    await expect(page.locator('.document .image img')).toHaveCount(1)
    await momark.command('save')
    await expect
      .poll(() => momark.read('libro.md').catch(() => ''))
      .toContain('![libro-1](images/libro-1.png)')
    await expect
      .poll(() => page.locator('.document .image img').evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(1)
  })
})
