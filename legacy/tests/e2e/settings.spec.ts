import { expect, openSettings, tabs, test } from './helpers'

test.use({ open: 'a.md', files: { 'a.md': '# T\n\n## One\n' } })

test('categories, search and closing', async ({ momark }) => {
  const { page } = momark
  await page.getByRole('button', { name: 'Settings' }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  const search = dialog.getByRole('searchbox')
  const labels = dialog.locator('.setting label')
  await expect(search).toBeFocused()
  await expect(labels).toHaveText(['Font', 'Justified text'])

  // By name, description or category, across all of them.
  await page.keyboard.type('IMÀGE')
  await expect(labels).toHaveText(['Include image labels'])
  await search.fill('typeface')
  await expect(labels).toHaveText(['Font'])
  await search.fill('number start')
  await expect(labels).toHaveText(['Start numbering from'])
  await search.fill('contents')
  await expect(labels).toHaveCount(4)
  await expect(dialog.locator('.settings-content h3')).toHaveText(['Contents', 'General'])
  // It can be changed right there.
  await dialog.getByLabel('Show the contents panel').uncheck()
  await expect(page.locator('.toc-panel li')).toHaveCount(0)
  await search.fill('zzz')
  await expect(dialog.getByText('No setting matches “zzz”.')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.document')).toBeFocused()

  await openSettings(page, 'General')
  await expect(labels).toHaveText([
    'Save by itself',
    'Language',
    'Show the contents panel',
    'Show the panel of imported documents',
  ])
  await page.mouse.click(5, 300) // Outside.
  await expect(page.locator('dialog')).toHaveCount(0)

  // From the menu; switching tab closes it.
  await momark.command('settings')
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Control+t')
  await expect(tabs(page)).toHaveCount(2)
  await expect(page.locator('dialog')).toHaveCount(0)
})

test.describe('language', () => {
  test.use({ language: null })
  test('Italian is longer, but the toolbar stays on one line', async ({ momark }) => {
    test.skip(Boolean(process.env.CI), 'It depends on the font of Windows: see tests/windows')
    const { app, page } = momark
    await (await app.browserWindow(page)).evaluate((w) => w.setContentSize(1240, 700))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1240)
    expect(await page.locator('.toolbar').evaluate((e) => e.clientHeight)).toBeLessThan(50)
  })

  test('is saved for the next start', async ({ momark }) => {
    const { page } = momark
    await page.getByRole('button', { name: 'Impostazioni' }).click()
    await page.getByRole('button', { name: 'Generale' }).click()
    await page.getByLabel('Lingua').selectOption('English')
    await expect(page.getByText('La lingua cambierà alla prossima apertura')).toBeVisible()
    await expect.poll(() => momark.read('.profile/language').catch(() => '')).toBe('en')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Impostazioni' }).click()
    await page.getByRole('button', { name: 'Generale' }).click()
    await expect(page.getByLabel('Lingua')).toHaveValue('en')
  })
})
