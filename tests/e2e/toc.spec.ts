import type { Page } from '@playwright/test'
import { type App, expect, test } from './helpers'

const MAIN = `# Book

[toc]

## One

*  untouched   list

![Cat](cat.png)

### Deep

!include [Two](two.md)
`

const panel = (page: Page) => page.locator('.toc-panel li')

/** Replace the native right-click menu by one that chooses `label`, or null to only read it. */
async function chooseFromMenu({ app }: App, label: string | null) {
  await app.evaluate(({ Menu }, wanted) => {
    const shown = ((globalThis as { menus?: string[][] }).menus = [] as string[][])
    Menu.buildFromTemplate = ((items: { label?: string; click?: () => void }[]) => ({
      popup: () => {
        shown.push(items.map((item) => item.label ?? '-'))
        items.find((item) => item.label === wanted)?.click?.()
      },
    })) as never
  }, label)
}
const menus = ({ app }: App) => app.evaluate(() => (globalThis as { menus?: string[][] }).menus)

test.use({ open: 'main.md', files: { 'main.md': MAIN, 'two.md': '## Two\n\nEnd.\n' } })

test('the panel follows headings as they are added, changed and removed', async ({ momark }) => {
  const { page } = momark
  await expect(panel(page)).toHaveText(['Book', 'One', 'Deep', 'Two'])
  await page.locator('.document h3').click()
  await page.keyboard.press('End')
  await page.keyboard.type('er')
  await expect(panel(page)).toHaveText(['Book', 'One', 'Deeper', 'Two'])
  await page.keyboard.press('Enter')
  await page.keyboard.type('## New')
  await expect(panel(page)).toHaveText(['Book', 'One', 'Deeper', 'New', 'Two'])
  await page.getByLabel('Text style').selectOption('0')
  await expect(panel(page)).toHaveText(['Book', 'One', 'Deeper', 'Two'])
})

test('the panel can be hidden, and stays so', async ({ momark }) => {
  const { page } = momark
  await page.getByRole('button', { name: 'Hide the contents panel' }).click()
  await expect(panel(page)).toHaveCount(0)
  await page.reload()
  await page.locator('.document').waitFor()
  await expect(panel(page)).toHaveCount(0)
  await momark.command('togglePanel')
  await expect(panel(page)).toHaveCount(4)
})

test('options change the panel, the document and other windows', async ({ momark }) => {
  const { app, page } = momark
  await expect(panel(page)).toHaveCount(4)
  const opened = app.waitForEvent('window')
  await page.keyboard.press('Control+t')
  await app.evaluate(({ BrowserWindow, Menu }) => {
    const file = Menu.getApplicationMenu()!.items[0]!.submenu!
    const item = file.items.find(({ label }) => label === 'New window')!
    item.click(undefined, BrowserWindow.getAllWindows()[0])
  })
  const other = await opened
  await page.keyboard.press('Control+w')

  await page.getByRole('button', { name: 'Contents options' }).click()
  await page.getByLabel('Show down to').selectOption('2')
  await expect(panel(page)).toHaveText(['Book', 'One', 'Two'])
  await page.getByLabel('Include image labels').check()
  await page.getByLabel('Include the table of contents itself').check()
  const expected = ['Book', 'Contents', 'One', 'Cat', 'Two']
  await expect(panel(page)).toHaveText(expected)
  await expect(page.locator('.document .toc li')).toHaveText(expected)

  await other.getByRole('button', { name: 'Contents options' }).click()
  await expect(other.getByLabel('Show down to')).toHaveValue('2')

  await momark.onSaveDialog('all.md')
  await momark.command('export')
  await expect.poll(() => momark.read('all.md').catch(() => '')).toContain('    - [Cat](#figure-cat)')
  expect(await momark.read('all.md')).not.toContain('[Deep](')
})

test('an excluded heading stays excluded when its text and level change', async ({ momark }) => {
  const { page } = momark
  await chooseFromMenu(momark, 'Exclude from contents')
  await page.locator('.document h2').first().click({ button: 'right' })
  await expect(panel(page)).toHaveText(['Book', 'Deep', 'Two'])
  await momark.command('save')
  const saved = MAIN.replace('## One', '<!-- omit from toc -->\n## One')
  await expect.poll(() => momark.read('main.md')).toBe(saved)

  await page.locator('.document h2').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' more')
  await page.getByLabel('Text style').selectOption('3')
  await momark.command('save')
  await expect
    .poll(() => momark.read('main.md'))
    .toBe(MAIN.replace('## One', '<!-- omit from toc -->\n### One more'))
  await expect(panel(page)).toHaveText(['Book', 'Deep', 'Two'])

  // Read back from the file, then included again. The rest stays as it was.
  await page.reload()
  await expect(page.locator('.document h3[data-omitted]')).toHaveText('One more')
  await chooseFromMenu(momark, 'Include in contents')
  await page.locator('.document h3').first().click({ button: 'right' })
  await expect(panel(page)).toHaveText(['Book', 'One more', 'Deep', 'Two'])
  await momark.command('save')
  await expect.poll(() => momark.read('main.md')).toBe(MAIN.replace('## One', '### One more'))
})

test('excluding from the panel, and undoing it', async ({ momark }) => {
  const { page } = momark
  await chooseFromMenu(momark, 'Exclude from contents')
  await panel(page).getByText('Deep').click({ button: 'right' })
  await expect(panel(page)).toHaveText(['Book', 'One', 'Two'])
  await momark.command('undo')
  await expect(panel(page)).toHaveText(['Book', 'One', 'Deep', 'Two'])
  await chooseFromMenu(momark, null)
  await panel(page).getByText('Two').click({ button: 'right' })
  await expect.poll(() => menus(momark)).toEqual([['Edit chapter', 'Remove from this document']])
})

test('image labels can be changed', async ({ momark }) => {
  const { page } = momark
  await chooseFromMenu(momark, 'Image label…')
  await page.locator('.document img[data-label]').click({ button: 'right' })
  await page.getByRole('textbox', { name: 'Image label' }).fill('My cat')
  await page.keyboard.press('Enter')
  await momark.command('save')
  await expect.poll(() => momark.read('main.md')).toBe(MAIN.replace('[Cat]', '[My cat]'))
})

test.describe('navigation', () => {
  const long = `# Book\n\n${'text\n\n'.repeat(80)}## Far\n\n${'text\n\n'.repeat(80)}`
  test.use({ files: { 'main.md': long } })

  test('clicking scrolls there, in both views', async ({ momark }) => {
    const { page } = momark
    const topOf = (selector: string) =>
      page.evaluate((s) => {
        const page = document.querySelector('.page')!.getBoundingClientRect()
        const target = [...document.querySelectorAll(s)].find((e) => e.textContent!.includes('Far'))
        return target ? target.getBoundingClientRect().top - page.top : -1
      }, selector)
    await panel(page).getByText('Far').click()
    await expect.poll(() => topOf('.document h2').then(Math.round)).toBe(20)
    await page.getByRole('button', { name: 'Source' }).click()
    await expect(page.locator('.cm-content')).toBeVisible()
    await panel(page).getByText('Far').click()
    await expect.poll(() => topOf('.cm-line').then((top) => top >= 0 && top < 40)).toBe(true)
  })
})

test('the panel also works in the source', async ({ momark }) => {
  const { page } = momark
  await page.getByRole('button', { name: 'Source' }).click()
  await expect(page.locator('.cm-content')).toBeVisible()
  await expect(panel(page)).toHaveText(['Book', 'One', 'Deep', 'Two'])
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('# First\n\n')
  await expect(panel(page)).toHaveText(['First', 'Book', 'One', 'Deep', 'Two'])
  await chooseFromMenu(momark, 'Exclude from contents')
  await panel(page).getByText('One').click({ button: 'right' })
  await expect(panel(page)).toHaveText(['First', 'Book', 'Deep', 'Two'])
  await momark.command('save')
  await expect
    .poll(() => momark.read('main.md'))
    .toBe(`# First\n\n${MAIN.replace('## One', '<!-- omit from toc -->\n## One')}`)
})
