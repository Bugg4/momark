import type { ElectronApplication } from '@playwright/test'
import { activeTab, current, expect, tabs, test } from './helpers'

const LONG = `# A\n\n${'text\n\n'.repeat(100)}end a\n`
test.use({ open: 'a.md', files: { 'a.md': LONG, 'b.md': '# B\n', 'c.md': '# C\n' } })

const closeWindow = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())

test('the keys of Chrome', async ({ momark }) => {
  const { page } = momark
  const press = (key: string) => page.keyboard.press(key)
  await press('Control+t')
  await expect(tabs(page)).toHaveText(['a.md', 'Untitled'])
  await expect(current(page).locator('.document')).toBeFocused()
  // Files take the place of a blank tab, and are not opened twice.
  await momark.onOpenDialog('b.md', 'c.md', 'a.md', 'c.md')
  await current(page).getByRole('button', { name: 'Open…' }).click()
  await expect(tabs(page)).toHaveText(['a.md', 'b.md', 'c.md'])
  await expect(activeTab(page)).toHaveText('c.md')

  for (const [key, name] of [
    ['Control+Tab', 'a.md'],
    ['Control+Shift+Tab', 'c.md'],
    ['Control+PageUp', 'b.md'],
    ['Control+PageDown', 'c.md'],
    ['Control+1', 'a.md'],
    ['Control+2', 'b.md'],
    ['Control+9', 'c.md'],
    ['Control+7', 'c.md'],
  ] as const) {
    await press(key)
    await expect(activeTab(page), key).toHaveText(name)
  }
  await press('Control+Shift+PageUp')
  await expect(tabs(page)).toHaveText(['a.md', 'c.md', 'b.md'])

  await press('Control+w')
  await expect(tabs(page)).toHaveText(['a.md', 'b.md'])
  await press('Control+F4')
  await expect(tabs(page)).toHaveText(['a.md'])
  await press('Control+Shift+T')
  await press('Control+Shift+T')
  await expect(tabs(page)).toHaveText(['a.md', 'c.md', 'b.md'])
  await expect(activeTab(page)).toHaveText('c.md')
})

test('with the mouse: choose, move, close', async ({ momark }) => {
  const { page } = momark
  await momark.onOpenDialog('b.md', 'c.md')
  await page.getByRole('button', { name: 'Open…' }).click()
  await expect(tabs(page)).toHaveText(['a.md', 'b.md', 'c.md'])
  const tab = (name: string) => page.locator('.tab', { hasText: name })
  await tab('a.md').click()
  await expect(activeTab(page)).toHaveText('a.md')
  await tab('a.md').dragTo(tab('c.md'))
  await expect(tabs(page)).toHaveText(['b.md', 'c.md', 'a.md'])
  await tab('c.md').click({ button: 'middle' })
  await expect(tabs(page)).toHaveText(['b.md', 'a.md'])
  await tab('b.md').getByRole('button', { name: 'Close tab' }).click()
  await expect(tabs(page)).toHaveText(['a.md'])
  await page.getByRole('button', { name: 'New tab' }).click()
  await expect(tabs(page)).toHaveText(['a.md', 'Untitled'])
})

test('a tab keeps its place, its text and its undo history', async ({ momark }) => {
  const { page } = momark
  await page.locator('.document').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('kept')
  const scroll = () => current(page).locator('.page').evaluate((element) => element.scrollTop)
  const before = await scroll()
  expect(before).toBeGreaterThan(500)
  await page.keyboard.press('Control+t')
  await expect(current(page).locator('.document')).toBeFocused()
  await expect(activeTab(page)).toHaveText('Untitled')
  await page.keyboard.type('other')
  await expect(page.getByRole('img', { name: 'Not saved yet' })).toHaveCount(2)
  await page.keyboard.press('Control+1')
  await expect(activeTab(page)).toHaveText('a.md')
  expect(await scroll()).toBe(before)
  await page.keyboard.type('!')
  await expect(current(page).locator('.document')).toContainText('kept!')
  await expect(current(page).locator('.document')).not.toContainText('other')
  // Slow typing takes more than one step.
  await expect(async () => {
    await momark.command('undo')
    await expect(current(page).locator('.document')).not.toContainText('kept', { timeout: 300 })
  }).toPass()
  await expect(page.getByRole('img', { name: 'Not saved yet' })).toHaveCount(1)
})

test('unsaved tabs are asked about before closing them or the window', async ({ momark }) => {
  const { app, page } = momark
  await momark.onOpenDialog('b.md')
  await page.getByRole('button', { name: 'Open…' }).click()
  await expect(activeTab(page)).toHaveText('b.md')
  await expect(current(page).locator('h1')).toHaveText('B')
  await page.keyboard.type('1')
  await expect(page.locator('.tab-dirty')).toHaveCount(1)
  await page.keyboard.press('Control+1')
  await expect(activeTab(page)).toHaveText('a.md')
  await page.keyboard.type('2')
  await expect(page.locator('.tab-dirty')).toHaveCount(2)

  // Cancelling keeps everything open.
  await momark.onMessageBox(2)
  await page.keyboard.press('Control+w')
  await page.waitForTimeout(150)
  await closeWindow(app)
  await page.waitForTimeout(150)
  await expect(tabs(page)).toHaveText(['a.md', 'b.md'])

  // Not saving one tab leaves its file alone.
  await momark.onMessageBox(1)
  await page.keyboard.press('Control+w')
  await expect(tabs(page)).toHaveText(['b.md'])
  expect(await momark.read('a.md')).toBe(LONG)

  await page.keyboard.press('Control+t')
  await expect(activeTab(page)).toHaveText('Untitled')
  await expect(current(page).locator('.document')).toBeFocused()
  await page.keyboard.type('three')
  await expect(page.locator('.tab-dirty')).toHaveCount(2)
  await momark.onMessageBox(0)
  await momark.onSaveDialog('new.md')
  const closed = page.waitForEvent('close')
  await closeWindow(app)
  await closed
  expect(await momark.read('b.md')).toBe('# 1B\n')
  expect(await momark.read('new.md')).toBe('three\n')
})

test('removing a chapter with the right mouse button', async ({ momark }) => {
  const { app, page } = momark
  await momark.write('main.md', 'x\n\n!include [B](b.md)\n\ny\n')
  await momark.onOpenDialog('main.md')
  await page.getByRole('button', { name: 'Open…' }).click()
  await app.evaluate(({ Menu }) => {
    Menu.buildFromTemplate = ((items: { label?: string; click?: () => void }[]) => ({
      popup: () => items.find(({ label }) => label === 'Remove from this document')?.click?.(),
    })) as never
  })
  await page.locator('.chapter').click({ button: 'right' })
  await expect(page.locator('.chapter')).toHaveCount(0)
  await expect(tabs(page)).toHaveText(['a.md', 'main.md'])
  await momark.command('save')
  await expect.poll(() => momark.read('main.md')).toBe('x\n\ny\n')
})
