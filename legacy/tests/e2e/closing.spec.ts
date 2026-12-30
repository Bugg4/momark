import { expect, test } from './helpers'

test.use({ open: 'a.md', files: { 'a.md': 'uno\n' } })

const close = (app: import('@playwright/test').ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())

test('asks before losing changes', async ({ momark }) => {
  const { app, page } = momark
  await page.locator('.document p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type('due')
  const title = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle())
  await expect.poll(title).toBe('• a.md – MoMark')

  await momark.onMessageBox(2)
  await close(app)
  await page.waitForTimeout(200)
  await expect(page.locator('.document')).toContainText('unodue')

  await momark.onMessageBox(0)
  const closed = page.waitForEvent('close')
  await close(app)
  await closed
  expect(await momark.read('a.md')).toBe('unodue\n')
})

test.describe('language', () => {
  test.use({ language: null })
  test('is Italian until another one is chosen', async ({ momark }) => {
    const { app, page } = momark
    await expect(page.getByRole('button', { name: 'Grassetto' })).toBeVisible()
    await page.getByRole('button', { name: 'Sorgente' }).click()
    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+f')
    await expect(page.getByPlaceholder('Trova')).toBeVisible()
    await expect(page.locator('.cm-search')).toContainText('parole intere')

    await momark.onMessageBox(0)
    const menu = () =>
      app.evaluate(({ Menu }) => {
        const view = Menu.getApplicationMenu()!.items[2]!
        const language = view.submenu!.items.at(-1)!
        language.submenu!.items.find((item) => item.label === 'English')!.click()
        return [view.label, language.label]
      })
    expect(await menu()).toEqual(['Visualizza', 'Lingua / Language'])
    await expect.poll(() => momark.read('.profile/language').catch(() => '')).toBe('en')
  })
})

test.describe('a language chosen before', () => {
  test.use({ language: null, files: { '.profile/language': 'en' } })
  test('is used', async ({ momark }) => {
    await expect(momark.page.getByRole('button', { name: 'Bold' })).toBeVisible()
  })
})
