import type { Page } from '@playwright/test'
import { expect, openSettings, test } from './helpers'

const MAIN = '# T\n\ntext `code`\n\n!include [One](one.md)\n'
test.use({ open: 'a.md', files: { 'a.md': MAIN, 'one.md': 'one\n' } })

const fontOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => getComputedStyle(element).fontFamily)
const select = (page: Page) => page.getByLabel('Font', { exact: true })

test('the font is one of the system, and is kept in the document', async ({ momark }) => {
  const { page } = momark
  const usual = await fontOf(page, '.document h1')
  await openSettings(page, 'Appearance')
  await expect.poll(() => select(page).locator('option').count()).toBeGreaterThan(1)
  const font = (await select(page).locator('option').nth(1).textContent())!
  // However long their names are, nothing is wider than the dialog.
  const overflow = await page.locator('.settings-content').evaluate((e) => e.scrollWidth - e.clientWidth)
  expect(overflow).toBe(0)
  await select(page).selectOption(font)
  for (const selector of ['.document h1', '.document p', '.chapter-body p']) {
    await expect.poll(() => fontOf(page, selector), selector).toMatch(new RegExp(`^"?${font}"?,`))
  }
  expect(await fontOf(page, '.document code')).not.toContain(font)
  await momark.command('save')
  await expect.poll(() => momark.read('a.md')).toMatch(/^---\nmomark:\n {2}font: .+\n---\n\n# T\n/)

  await page.reload()
  await expect.poll(() => fontOf(page, '.document h1')).toContain(font)
  await openSettings(page, 'Appearance')
  await expect(select(page)).toHaveValue(font)
  await select(page).selectOption('Default')
  await expect.poll(() => fontOf(page, '.document h1')).toBe(usual)
  await momark.command('save')
  await expect.poll(() => momark.read('a.md')).toBe(MAIN)
})

test.describe('a font this computer does not have', () => {
  const text = `---\nmomark:\n  font: No Such Font\n---\n\n${MAIN}`
  test.use({ files: { 'a.md': text, 'one.md': 'one\n' } })
  test('is reported and kept', async ({ momark }) => {
    const { page } = momark
    await openSettings(page, 'Appearance')
    await expect(select(page).locator('option:checked')).toHaveText('No Such Font (not installed)')
    await page.keyboard.press('Escape')
    await page.locator('.document h1').click()
    await page.keyboard.type('x')
    await momark.command('save')
    await expect.poll(() => momark.read('a.md')).toMatch(/^---\nmomark:\n {2}font: No Such Font\n---\n\n# .*x/)
  })
})
