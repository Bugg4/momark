import type { Page } from '@playwright/test'
import { type App, expect, openSettings, test } from './helpers'

const LONG =
  "La responsabilità dell'operatore socio-sanitario comprende l'accompagnamento quotidiano della persona fragile, l'organizzazione degli interventi e la **comunicazione costante** con l'équipe multidisciplinare che ne segue il percorso assistenziale, anche quando la situazione è complessa."

const resize = async ({ app, page }: App, width: number) => {
  await (await app.browserWindow(page)).evaluate((w, size) => w.setContentSize(size, 800), width)
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width)
}
/** Replace the right-click menu by one that chooses `label`. */
const choose = ({ app }: App, label: string) =>
  app.evaluate(({ Menu }, wanted) => {
    Menu.buildFromTemplate = ((items: { label?: string; click?: () => void }[]) => ({
      popup: () => items.find((item) => item.label === wanted)?.click?.(),
    })) as never
  }, label)

test.describe('justified text', () => {
  const text = `# T\n\n${LONG}\n\n- ${LONG}\n\n| a |\n| - |\n| ${LONG} |\n\n!include [C](c.md)\n`
  test.use({ open: 'a.md', files: { 'a.md': text, 'c.md': `${LONG}\n` } })

  /** For each line of a paragraph, how far its end is from the margin, and its height. */
  const ends = (page: Page, selector: string) =>
    page.locator(selector).first().evaluate((paragraph) => {
      const { right, height } = paragraph.getBoundingClientRect()
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
      const lines = new Map<number, number>()
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        for (let i = 0; i < node.length; i++) {
          if (node.data[i] === ' ') continue
          const range = document.createRange()
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const box = range.getBoundingClientRect()
          const line = Math.round((box.top + box.height / 2) / 10)
          const known = [...lines.keys()].find((key) => Math.abs(key - line) <= 1) ?? line
          lines.set(known, Math.max(lines.get(known) ?? 0, box.right))
        }
      }
      const planned = paragraph.querySelectorAll('.line-end, .line-hyphen, .line-break').length + 1
      const gaps = [...lines.values()].map((end) => Math.round(right - end))
      return { gaps, planned, lines: gaps.length, height: Math.round(height) }
    })

  const checkLines = async (page: Page, selector: string) => {
    await expect
      .poll(async () => {
        const { gaps, planned, lines } = await ends(page, selector)
        // A hyphen is drawn, not text: its line ends that much earlier. The last line is free.
        return { asPlanned: planned === lines, even: gaps.slice(0, -1).every((gap) => gap >= -1 && gap < 9) }
      })
      .toEqual({ asPlanned: true, even: true })
  }

  test('lines are even in the text, lists and chapters, at any width', async ({ momark }) => {
    const { page } = momark
    await resize(momark, 1240)
    await openSettings(page, 'Appearance')
    await page.getByLabel('Justified text').check()
    await page.keyboard.press('Escape')
    const places = ['.document > p', '.document li > p', '.chapter-body > p']
    for (const width of [1240, 1000, 1130]) {
      await resize(momark, width)
      for (const place of places) await checkLines(page, place)
    }
    await expect(page.locator('.document .line-hyphen').first()).toBeAttached()
    await expect(page.locator('.document td .line-end')).toHaveCount(0)

    // The lines are broken again while writing, and the text stays clean.
    await page.locator('.document').focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Home')
    await page.keyboard.type('Inoltre, come si vede, ')
    await checkLines(page, '.document > p')
    await momark.command('save')
    await expect
      .poll(() => momark.read('a.md'))
      .toBe(`---\nmomark:\n  justify: true\n---\n\n${text.replace('La resp', 'Inoltre, come si vede, La resp')}`)

    await openSettings(page, 'Appearance')
    await page.getByLabel('Justified text').uncheck()
    await expect(page.locator('.line-end, .line-hyphen, .line-break')).toHaveCount(0)
  })
})

test.describe('notes', () => {
  const text = 'One two three.\n\nLast[^1].\n\n[^1]: Old.\n'
  test.use({ open: 'a.md', files: { 'a.md': text } })

  test('are added to the selected text, changed and removed', async ({ momark }) => {
    const { page } = momark
    await page.locator('.document').focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.press('Control+Shift+ArrowRight')
    await page.keyboard.press('Control+Shift+ArrowRight')
    await choose(momark, 'Add a note…')
    const words = (await page.getByText('One two three.').boundingBox())!
    await page.mouse.click(words.x + 12, words.y + words.height / 2, { button: 'right' })
    const field = page.getByRole('textbox', { name: 'Note' })
    await field.fill('New')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('with two lines.')
    await page.keyboard.press('Enter')
    await momark.command('save')
    // It comes first, so it is number 1.
    await expect
      .poll(() => momark.read('a.md'))
      .toBe('One two[^1] three.\n\nLast[^2].\n\n[^1]: New\n\n    with two lines.\n\n[^2]: Old.\n')

    await choose(momark, 'Edit the note…')
    await page.locator('.document sup').nth(1).hover()
    await expect(page.locator('.document sup').nth(1)).toHaveAttribute('title', 'Old.')
    await page.locator('.document sup').nth(1).click({ button: 'right' })
    await expect(field).toHaveValue('Old.')
    await field.fill('Newer.')
    await page.getByRole('button', { name: 'OK' }).click()
    await choose(momark, 'Remove the note')
    await page.locator('.document sup').first().click({ button: 'right' })
    await momark.command('save')
    await expect.poll(() => momark.read('a.md')).toBe('One two three.\n\nLast[^1].\n\n[^1]: Newer.\n')
  })

  test.describe('in the middle of the document', () => {
    const scattered = '# A\n\n[^b]: Named.\n\nx[^2] y[^b]\n\n[^2]: Second.\n\n## B\n\nlast words\n'
    test.use({ files: { 'a.md': scattered } })
    test('are gathered at its end, in order', async ({ momark }) => {
      const { page } = momark
      await page.locator('.document').focus()
      await page.keyboard.press('Control+Home')
      await page.keyboard.press('End')
      await momark.command('note')
      await page.getByRole('textbox', { name: 'Note' }).fill('First.')
      await page.keyboard.press('Enter')
      await expect(page.locator('.document')).toBeFocused()
      // The cursor is still after the new number.
      await page.keyboard.type('!')
      await momark.command('save')
      await expect
        .poll(() => momark.read('a.md'))
        .toBe('# A[^1]!\n\nx[^2] y[^b]\n\n## B\n\nlast words\n\n[^1]: First.\n\n[^2]: Second.\n\n[^b]: Named.\n')
      await momark.command('undo')
      await momark.command('undo')
      await momark.command('save')
      await expect.poll(() => momark.read('a.md')).toBe(scattered)
    })
  })

  test('also from the menu, where the cursor is', async ({ momark }) => {
    const { page } = momark
    await page.getByText('One two three.').click()
    await page.keyboard.press('End')
    await momark.command('note')
    await page.getByRole('textbox', { name: 'Note' }).fill('Here')
    await page.keyboard.press('Enter')
    await expect(page.locator('.document sup')).toHaveText(['1', '2'])
    await page.keyboard.type(' More')
    await expect(page.locator('.document > p').first()).toHaveText('One two three.1 More')
  })
})

test('underline: button, keys, and typing the tags', async ({ momark }) => {
  const { page } = momark
  await momark.onSaveDialog('a.md')
  await page.keyboard.type('a ')
  await page.keyboard.press('Control+u')
  await expect(page.getByRole('button', { name: 'Underline' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.type('b')
  await page.getByRole('button', { name: 'Underline' }).click()
  await page.keyboard.type(' c <u>d</u> e')
  await expect(page.locator('.document ins')).toHaveText('b')
  await expect(page.locator('.document u')).toHaveText('d')
  await momark.command('save')
  await expect.poll(() => momark.read('a.md').catch(() => '')).toBe('a <ins>b</ins> c <u>d</u> e\n')
})

test('zoom keys, whatever the keyboard', async ({ momark }) => {
  const { app, page } = momark
  const level = async () => (await app.browserWindow(page)).evaluate((w) => w.webContents.getZoomLevel())
  const press = (key: string, code: string, shiftKey = false) =>
    page.evaluate(
      (init) =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', { ...init, ctrlKey: true, bubbles: true, cancelable: true }),
        ),
      { key, code, shiftKey },
    )
  await press('+', 'BracketRight') // Italian.
  await expect.poll(level).toBe(0.5)
  await press('=', 'Equal') // American.
  await expect.poll(level).toBe(1)
  await press('*', 'Equal', true) // Not a zoom key.
  await press('+', 'Equal', true)
  await expect.poll(level).toBe(1.5)
  await press('+', 'NumpadAdd')
  await expect.poll(level).toBe(2)
  await press('-', 'Slash')
  await expect.poll(level).toBe(1.5)
  await press('0', 'Digit0')
  await expect.poll(level).toBe(0)
})
