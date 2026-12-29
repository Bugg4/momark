import type { Page } from '@playwright/test'
import { activeTab, expect, openSettings, tabs, test } from './helpers'

const MAIN = '# Book\n\n[toc]\n\n## One\n\n!include [Two](two.md)\n\n## Three\n'
test.use({ open: 'main.md', files: { 'main.md': MAIN, 'two.md': '## Two\n\n### Deep\n' } })

const panel = (page: Page) => page.locator('.toc-panel li')
/** Numbers drawn before the headings, those of chapters included. */
const drawn = (page: Page) =>
  page.locator('.document :is(h1, h2, h3)').evaluateAll((headings) =>
    headings.map((heading) => {
      const { content } = getComputedStyle(heading, '::before')
      return content === 'none' ? '' : JSON.parse(content)
    }),
  )
const HEADER = '---\nmomark:\n  heading-numbering: 1.2.3\n  heading-numbering-from: 2\n---\n\n'

test('numbers follow the document, its chapters and its contents', async ({ momark }) => {
  const { page } = momark
  await openSettings(page, 'Numbering')
  await page.getByLabel('Number headings').selectOption('1.2.3')
  // The only heading 1 is taken as the title.
  await expect(page.getByLabel('Start numbering from')).toHaveValue('2')
  await expect.poll(() => drawn(page)).toEqual(['', '1.', '2.', '2.1', '3.'])
  const listed = ['Book', '1. One', '2. Two', '2.1 Deep', '3. Three']
  await expect(panel(page)).toHaveText(listed)
  await expect(page.locator('.document .toc li')).toHaveText(listed)
  await expect(page.locator('.tab-dirty')).toHaveCount(1)

  // A new heading renumbers what follows, chapters too. The text has no numbers.
  await page.keyboard.press('Escape')
  await page.locator('.document h2', { hasText: 'One' }).click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.type('## Zero')
  await expect(panel(page)).toHaveText(['Book', '1. Zero', '2. One', '3. Two', '3.1 Deep', '4. Three'])
  await expect.poll(() => drawn(page)).toEqual(['', '1.', '2.', '3.', '3.1', '4.'])
  await momark.command('save')
  await expect.poll(() => momark.read('main.md')).toBe(HEADER + MAIN.replace('## One', '## Zero\n\n## One'))

  await openSettings(page, 'Numbering')
  await page.getByLabel('Number headings').selectOption('A.b.c')
  await page.getByLabel('Start numbering from').selectOption('1')
  await expect.poll(() => drawn(page)).toEqual(['A.', 'A.a', 'A.b', 'A.c', 'A.c.a', 'A.d'])
  await page.getByLabel('Number headings').selectOption('No')
  await expect.poll(() => drawn(page)).toEqual(['', '', '', '', '', ''])
  await momark.command('save')
  await expect.poll(() => momark.read('main.md')).toBe(MAIN.replace('## One', '## Zero\n\n## One'))
})

test('it belongs to the document, and works in the source', async ({ momark }) => {
  const { page } = momark
  await page.getByRole('button', { name: 'Source' }).click()
  await openSettings(page, 'Numbering')
  await page.getByLabel('Number headings').selectOption('1.2.3')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-content')).toContainText('heading-numbering: 1.2.3')
  await expect(panel(page)).toHaveText(['Book', '1. One', '2. Two', '2.1 Deep', '3. Three'])
  await momark.command('save')
  await expect.poll(() => momark.read('main.md')).toBe(HEADER + MAIN)
  await page.getByRole('button', { name: 'Document', exact: true }).click()
  await expect.poll(() => drawn(page)).toEqual(['', '1.', '2.', '2.1', '3.'])

  // On its own, the chapter has no numbers.
  await page.locator('.chapter').getByText('Deep').click()
  await expect(activeTab(page)).toHaveText('two.md')
  await expect(tabs(page)).toHaveCount(2)
  const chapter = page.locator('.document-view:not(.hidden)')
  await expect(chapter.locator('.toc-panel li')).toHaveText(['Two', 'Deep'])
})
