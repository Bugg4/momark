import type { Page } from '@playwright/test'
import { activeTab, type App, current, expect, test } from './helpers'

const MAIN = '# Book\n\n!include [One](ch/1.md)\n\n!include [Gone](no.md)\n'
test.use({
  open: 'main.md',
  files: {
    'main.md': MAIN,
    'ch/1.md': '## One\n\n!include [Two](2.md)\n\n!include [Book](../main.md)\n',
    'ch/2.md': 'two\n\n!include [Three](3.md)\n',
    'ch/3.md': 'three\n',
  },
})

/** The tree as indented lines. */
const tree = (page: Page) =>
  current(page)
    .locator('.imports-panel .branch')
    .evaluateAll((branches) =>
      branches.map((branch) => {
        let depth = -1
        for (let list = branch.closest('ul'); list; list = list.parentElement!.closest('ul')) depth++
        const name = branch.querySelector('span')!.textContent
        return '  '.repeat(depth) + name + (branch.querySelector('.problem') ? ' !' : '')
      }),
    )
const resize = async ({ app, page }: App, width: number) => {
  await (await app.browserWindow(page)).evaluate((w, size) => w.setContentSize(size, 800), width)
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width)
}
const FULL = ['One', '  Two', '    Three', '  Book !', 'Gone !']

test('the tree follows the imports, at any depth and in both views', async ({ momark }) => {
  const { page } = momark
  await resize(momark, 1240)
  await expect.poll(() => tree(page)).toEqual(FULL)
  await page.getByRole('button', { name: 'Source' }).click()
  await expect(page.locator('.cm-content')).toBeVisible()
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await momark.write('50%.md', 'half\n')
  await page.keyboard.type('\n!include [Again](ch/2.md)\n\n!include [Half](50%.md)\n')
  await expect.poll(() => tree(page)).toEqual([...FULL, 'Again', '  Three', 'Half'])
  await page.getByRole('button', { name: 'Document', exact: true }).click()
  await expect.poll(() => tree(page)).toEqual([...FULL, 'Again', '  Three', 'Half'])
})

test('opening, collapsing and hiding', async ({ momark }) => {
  const { page } = momark
  await resize(momark, 1240)
  await expect.poll(() => tree(page)).toEqual(FULL)
  await expect(page.locator('.imports-panel').getByRole('button', { name: 'Gone' })).toBeDisabled()
  await page.getByRole('button', { name: 'Collapse One' }).click()
  await expect.poll(() => tree(page)).toEqual(['One', 'Gone !'])
  await page.getByRole('button', { name: 'Expand One' }).click()

  await page.locator('.imports-panel').getByRole('button', { name: 'Three', exact: true }).click()
  await expect(activeTab(page)).toHaveText('3.md')
  await expect(current(page).getByText('This document does not import others.')).toBeVisible()

  // A chapter saved with a new import updates the tree of the main document.
  await expect(current(page).locator('.document')).toBeFocused()
  await momark.write('ch/4.md', 'four\n')
  await momark.write('ch/3.md', 'three\n\n!include [Four](4.md)\n')
  await page.keyboard.press('Control+w')
  await expect(activeTab(page)).toHaveText('main.md')
  await expect.poll(() => tree(page)).toEqual(['One', '  Two', '    Three', '      Four', '  Book !', 'Gone !'])

  await page.getByRole('button', { name: 'Hide the imported documents' }).click()
  await page.reload()
  await expect(page.locator('.document')).toBeVisible()
  await expect(page.locator('.imports-panel.closed')).toHaveCount(1)
  await momark.command('toggleImports')
  await expect.poll(() => tree(page)).toHaveLength(6)
})

test('in a small window it is closed until asked for', async ({ momark }) => {
  const { page } = momark
  await resize(momark, 800)
  await expect(page.locator('.imports-panel.closed')).toHaveCount(1)
  await page.getByRole('button', { name: 'Show the imported documents' }).click()
  await expect.poll(() => tree(page)).toEqual(FULL)
  await page.getByRole('button', { name: 'Hide the imported documents' }).click()
  await resize(momark, 1240)
  await expect.poll(() => tree(page)).toEqual(FULL)
})
