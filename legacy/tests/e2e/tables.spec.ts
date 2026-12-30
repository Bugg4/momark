import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

const LONG = 'Precipitevolissimevolmente'
const row = (cell: string) => `|${` ${cell} |`.repeat(12)}\n`
const TABLE = row(LONG) + row('---') + row('x')
const MAIN = `text  *as is*\n\n${TABLE}\nend\n\n!include [One](one.md)\n`
test.use({
  open: 'a.md',
  files: { 'a.md': MAIN, 'one.md': `<!-- momark: fit table -->\n${TABLE}` },
})

const measure = (page: Page, table: string) =>
  page.locator(table).evaluate((element) => {
    const box = element.getBoundingClientRect()
    const text = element.closest('.document')!.querySelector('p')!.getBoundingClientRect()
    return {
      insidePage: box.right <= text.right + 1,
      scrolls: element.scrollWidth > element.clientWidth + 1,
      scrollsDown: element.scrollHeight > element.clientHeight + 1,
    }
  })

test('a wide table scrolls, or wraps to fit, and remembers which', async ({ momark }) => {
  const { app, page } = momark
  await (await app.browserWindow(page)).evaluate((w) => w.setContentSize(1240, 800))
  const table = '.document > table'
  await expect.poll(() => measure(page, table)).toEqual({ insidePage: true, scrolls: true, scrollsDown: false })
  // In a chapter that says so, it fits.
  await expect
    .poll(() => measure(page, '.chapter table'))
    .toEqual({ insidePage: true, scrolls: false, scrollsDown: false })

  // The cursor stays in view while moving through the cells.
  await page.locator(`${table} th`).first().click()
  const scroll = page.getByRole('button', { name: 'If too wide, scroll sideways' })
  const fit = page.getByRole('button', { name: 'If too wide, wrap the text to fit the page' })
  await expect(scroll).toHaveAttribute('aria-pressed', 'true')
  for (let i = 0; i < 11; i++) await page.keyboard.press('Tab')
  await expect.poll(() => page.locator(table).evaluate((element) => element.scrollLeft)).toBeGreaterThan(300)

  await fit.click()
  await expect(fit).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => measure(page, table)).toEqual({ insidePage: true, scrolls: false, scrollsDown: false })
  await momark.command('save')
  await expect.poll(() => momark.read('a.md')).toContain('\n\n<!-- momark: fit table -->\n| Precip')
  expect(await momark.read('a.md')).toMatch(/^text {2}\*as is\*\n/)

  await page.reload()
  await expect.poll(() => measure(page, table)).toMatchObject({ scrolls: false })
  await page.locator(`${table} td`).first().click()
  await scroll.click()
  await expect.poll(() => measure(page, table)).toMatchObject({ scrolls: true })
  await momark.command('save')
  await expect.poll(() => momark.read('a.md')).not.toContain('momark:')
  await momark.command('undo')
  await expect.poll(() => measure(page, table)).toMatchObject({ scrolls: false })
})
