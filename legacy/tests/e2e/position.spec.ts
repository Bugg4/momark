import type { Page } from '@playwright/test'
import { activeTab, type App, current, expect, test } from './helpers'

const FILLER = 'some text\n\n'.repeat(40)
const MAIN = `---
momark:
  heading-numbering: 1.2.3
---

# Title

!include [Long](long.md)

${FILLER}Here is **some bold** and \\*more\\* text.

| one | two |
| --- | --- |
| a | target |

${FILLER}last line
`
test.use({ open: 'a.md', files: { 'a.md': MAIN, 'long.md': 'chapter\n\n'.repeat(60) } })

const toSource = async (page: Page) => {
  await page.getByRole('button', { name: 'Source' }).click()
  await expect(page.locator('.cm-content')).toBeFocused()
}
const toDocument = async (page: Page) => {
  await page.getByRole('button', { name: 'Document', exact: true }).click()
  await expect(page.locator('.document')).toBeFocused()
}
const resize = async ({ app, page }: App) => {
  await (await app.browserWindow(page)).evaluate((w) => w.setContentSize(1240, 800))
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1240)
  await expect(page.locator('.chapter p')).toHaveCount(60)
}
/** Height on the page of the text with these words. */
const topOf = (page: Page, words: string) =>
  current(page)
    .locator('.page')
    .evaluate((element, text) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const at = walker.currentNode.textContent!.indexOf(text)
        if (at < 0) continue
        const range = document.createRange()
        range.setStart(walker.currentNode, at)
        range.setEnd(walker.currentNode, at + 1)
        return Math.round(range.getBoundingClientRect().top - element.getBoundingClientRect().top)
      }
      return Number.NaN
    }, words)
const near = async (page: Page, words: string, wanted: number) => {
  await expect.poll(async () => Math.abs((await topOf(page, words)) - wanted)).toBeLessThan(12)
}

test('the cursor stays on its character, at the same height', async ({ momark }) => {
  const { page } = momark
  await resize(momark)
  await page.locator('.document').getByText('some bold').scrollIntoViewIfNeeded()
  await page.locator('.document').getByText('some bold').click()
  await page.keyboard.press('Home')
  for (let i = 0; i < 'Here is some b'.length; i++) await page.keyboard.press('ArrowRight')
  const top = await topOf(page, 'some bold')
  expect(top).toBeGreaterThan(100)

  await toSource(page)
  await near(page, 'some bold', top)
  await page.keyboard.type('1')
  await expect(page.locator('.cm-content')).toContainText('**some b1old**')
  // The chapter above is loaded again meanwhile.
  await toDocument(page)
  await expect(page.locator('.chapter p')).toHaveCount(60)
  await near(page, 'some b1old', top)
  await page.keyboard.type('2')
  await expect(page.locator('.document')).toContainText('some b12old and')

  // Through a table, too.
  await page.getByText('target').click()
  await page.keyboard.press('End')
  await toSource(page)
  await page.keyboard.type('3')
  await expect(page.locator('.cm-content')).toContainText('target3')
  await toDocument(page)
  await page.keyboard.type('4')
  await expect(page.locator('.document td').last()).toHaveText('target34')
  await momark.command('save')
  await expect.poll(() => momark.read('a.md')).toContain('Here is **some b12old** and \\*more\\* text.')
})

test('scrolled away from the cursor, what is read stays in view', async ({ momark }) => {
  const { page } = momark
  await resize(momark)
  await page.locator('.document h1').click()
  await page.getByText('target').evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await expect.poll(() => topOf(page, 'target')).toBeGreaterThan(200)
  await toSource(page)
  await expect.poll(() => topOf(page, 'target')).toBeGreaterThan(0)
  expect(await topOf(page, 'target')).toBeLessThan(760)
  await toDocument(page)
  await expect(page.locator('.chapter p')).toHaveCount(60)
  await expect.poll(() => topOf(page, 'target')).toBeGreaterThan(0)
  expect(await topOf(page, 'target')).toBeLessThan(760)
  // The cursor is still where it was.
  await page.keyboard.type('X')
  await expect(page.locator('.document h1')).toContainText('X')
})

test('at the very end, and in an empty document', async ({ momark }) => {
  const { page } = momark
  await resize(momark)
  await page.locator('.document').focus()
  await page.keyboard.press('Control+End')
  await toSource(page)
  await page.keyboard.type('!')
  await expect(page.locator('.cm-content')).toContainText('last line!')
  await toDocument(page)
  await page.keyboard.type('?')
  await expect(page.locator('.document')).toContainText('last line!?')

  await page.keyboard.press('Control+t')
  await expect(activeTab(page)).toHaveText('Untitled')
  await expect(current(page).locator('.document')).toBeFocused()
  await current(page).getByRole('button', { name: 'Source' }).click()
  await expect(current(page).locator('.cm-content')).toBeFocused()
  await page.keyboard.type('new')
  await current(page).getByRole('button', { name: 'Document', exact: true }).click()
  await expect(current(page).locator('.document')).toBeFocused()
  await page.keyboard.type('er')
  await expect(current(page).locator('.document')).toHaveText('newer')
})
