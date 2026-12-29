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

test.describe('Italian', () => {
  test.use({ language: 'it' })
  test('interface follows the system language', async ({ momark }) => {
    await expect(momark.page.getByRole('button', { name: 'Grassetto' })).toBeVisible()
    await expect(momark.page.getByRole('button', { name: 'Importa' })).toBeVisible()
  })
})
