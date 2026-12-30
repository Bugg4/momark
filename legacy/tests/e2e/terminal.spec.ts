import type { Page } from '@playwright/test'
import { type App, activeTab, current, expect, tabs, test } from './helpers'

const FOLDER = 'my $docs; & more'
test.use({
  open: `${FOLDER}/a.md`,
  files: { [`${FOLDER}/a.md`]: 'Text.\n\n!include [C](c.md)\n', [`${FOLDER}/c.md`]: 'Chapter.\n', 'other/b.md': 'B\n' },
})

const panel = (page: Page) => page.getByRole('region', { name: 'Terminal' })
const screen = (page: Page) => panel(page).locator('.terminal-view:not([hidden]) .xterm-rows')

/** Playwright has no Italian keyboard. */
const pressItalianKey = (page: Page) =>
  page.evaluate(() =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ò', code: 'Semicolon', ctrlKey: true, bubbles: true, cancelable: true }),
    ),
  )

/** A shell without anyone's own settings. */
async function open({ app, page }: App) {
  await app.evaluate(() => Object.assign(process.env, { SHELL: '/bin/sh', PS1: '> ', ENV: '' }))
  await pressItalianKey(page)
  await expect(screen(page)).toContainText('>')
  await expect(page.locator('.terminal-view textarea')).toBeFocused()
}

test('works on the documents, which follow at once', async ({ momark }) => {
  const { page, dir } = momark
  await page.locator('.document').focus()
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('New ')
  await open(momark)
  await page.keyboard.type('pwd; cat a.md\n')
  await expect(screen(page)).toContainText(`${dir}/${FOLDER}`)
  // It was saved on the way here.
  await expect(screen(page)).toContainText('New Text.')

  await page.keyboard.type("printf 'By an agent.\\n\\n!include [C](c.md)\\n' > a.md\n")
  await expect(page.locator('.document > p').first()).toHaveText('By an agent.')
  await page.keyboard.type('echo Changed. > c.md\n')
  await expect(page.locator('.chapter')).toContainText('Changed.')
  // The keyboard is still there, and keys that shells use do not reach the tabs.
  await page.keyboard.type('echo wrong')
  await page.keyboard.press('Control+w')
  await page.keyboard.type('right$((40+2))\n')
  await expect(screen(page)).toContainText('right42')
  await expect(tabs(page)).toHaveText(['a.md'])

  // The same key hides it, and it goes on where it was.
  await pressItalianKey(page)
  await expect(panel(page)).toBeHidden()
  await expect(page.locator('.document')).toBeFocused()
  await page.keyboard.press('Control+`')
  await expect(screen(page)).toContainText('right42')
  await expect(page.locator('.terminal-view textarea')).toBeFocused()
})

test('several, each in the folder of the document it was opened from', async ({ momark }) => {
  const { page, dir } = momark
  await open(momark)
  await momark.onOpenDialog('other/b.md')
  await current(page).getByRole('button', { name: 'Open…' }).click()
  await expect(activeTab(page)).toHaveText('b.md')
  await panel(page).getByRole('button', { name: 'New terminal' }).click()
  const names = panel(page).getByRole('tab')
  await expect(names).toHaveText([FOLDER, 'other'])
  await expect(screen(page)).toContainText('>')
  await page.keyboard.type('pwd\n')
  await expect(screen(page)).toContainText(`${dir}/other`)

  await page.keyboard.type('exit\n')
  await expect(names).toHaveText([FOLDER])
  await expect(screen(page)).not.toContainText('other')
  await panel(page).getByRole('button', { name: 'Close this terminal' }).click()
  await expect(panel(page)).toBeHidden()
  await expect(current(page).locator('.document')).toBeFocused()
  await page.keyboard.press('Control+`')
  await expect(names).toHaveText(['other'])
})

test('can be resized, and nothing is left running', async ({ momark }) => {
  const { app, page } = momark
  await (await app.browserWindow(page)).evaluate((w) => w.setContentSize(1100, 800))
  await expect.poll(() => page.evaluate(() => innerHeight)).toBe(800)
  await open(momark)
  await page.keyboard.type('echo pid=$$.; echo size=$(stty size)\n')
  await expect(screen(page)).toContainText(/pid=\d+/)
  const rows = async () => Number(/size=(\d+)/.exec((await screen(page).textContent())!)?.[1])
  await expect.poll(rows).toBeGreaterThan(5)
  const before = await rows()
  const pid = Number(/pid=(\d+)/.exec((await screen(page).textContent())!)![1])
  const box = (await panel(page).boundingBox())!
  await page.mouse.move(box.x + 300, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, box.y - 100, { steps: 4 })
  await page.mouse.up()
  expect(Math.round((await panel(page).boundingBox())!.height)).toBe(Math.round(box.height + 100))
  await page.keyboard.type('clear; echo size=$(stty size)\n')
  await expect.poll(rows).toBeGreaterThan(before + 3)

  const alive = () =>
    app.evaluate((_electron, pid) => {
      try {
        return process.kill(pid, 0)
      } catch {
        return false
      }
    }, pid)
  expect(await alive()).toBe(true)
  await page.reload()
  await expect.poll(alive).toBe(false)
  await expect(panel(page)).toHaveCount(0)
})
