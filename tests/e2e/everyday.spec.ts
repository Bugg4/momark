import { readFileSync } from 'node:fs'
import { chmod, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { activeTab, current, expect, openSettings, tabs, test } from './helpers'

const PICTURE = readFileSync('examples/immagini/paesaggio.png')
const LONG = `# A\n\n${Array.from({ length: 100 }, (_, i) => `line ${i}\n\n`).join('')}end\n`

test.use({ open: 'a.md', files: { 'a.md': LONG, 'b.md': '# B\n', 'c.md': '# C\n' } })

const state = (page: Page) => page.locator('.save-state')

test.describe('saving by itself', () => {
  /** A minute is too long to wait for. */
  const hurry = async (page: Page, minutes: number) => {
    await page.evaluate((autosave) => localStorage.setItem('settings', JSON.stringify({ autosave })), minutes)
    await page.reload()
    await page.locator('.document').waitFor()
  }

  test('writes the file, without losing the cursor or the undo history', async ({ momark }) => {
    const { page } = momark
    await hurry(page, 0.01)
    await expect(state(page)).toHaveText('Saved')
    await page.locator('.document').focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.type('One ')
    await expect(state(page)).toHaveText('Not saved')
    await expect(state(page)).toHaveText('Saved')
    expect(await momark.read('a.md')).toBe(LONG.replace('# A', '# One A'))
    await page.keyboard.type('two ')
    await expect.poll(() => momark.read('a.md')).toBe(LONG.replace('# A', '# One two A'))
    await momark.command('undo')
    await momark.command('undo')
    await expect.poll(() => momark.read('a.md')).toBe(LONG)
  })

  test('never replaces what another program wrote', async ({ momark }) => {
    const { page } = momark
    await hurry(page, 0.02)
    await page.locator('.document').focus()
    await page.keyboard.type('mine')
    await momark.write('a.md', 'theirs\n')
    await expect(page.getByRole('status')).toContainText('could not be saved by itself')
    await expect(state(page)).toHaveText('Not saved')
    expect(await momark.read('a.md')).toBe('theirs\n')
  })

  test('can be changed and switched off', async ({ momark }) => {
    const { page } = momark
    await openSettings(page, 'General')
    const choice = page.getByRole('combobox', { name: 'Save by itself' })
    await expect(choice).toHaveValue('1')
    await expect(choice.locator('option')).toHaveText(['No', 'Every minute', ...[2, 5, 10, 15].map((n) => `Every ${n} minutes`)])
    await choice.selectOption('No')
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('settings')!).autosave)).toBe(0)
    await page.keyboard.press('Escape')
    await page.locator('.document').focus()
    await page.keyboard.type('x')
    await page.waitForTimeout(800)
    await expect(state(page)).toHaveText('Not saved')
    expect(await momark.read('a.md')).toBe(LONG)
  })

  test('text without a file comes back after a crash', async ({ momark }) => {
    const { page, dir } = momark
    await hurry(page, 0.01)
    await page.keyboard.press('Control+t')
    await expect(activeTab(page)).toHaveText('Untitled')
    await expect(state(page)).toHaveCount(0)
    await expect(current(page).locator('.document')).toBeFocused()
    await page.keyboard.type('never saved')
    await expect.poll(() => momark.read('.profile/session.json').catch(() => '')).toContain('never saved')
    expect(await readdir(dir)).toEqual(['.profile', 'a.md', 'b.md', 'c.md'])

    const again = await momark.crash()
    await expect(tabs(again)).toHaveText(['a.md', 'Untitled'])
    await expect(activeTab(again)).toHaveText('Untitled')
    await expect(current(again).locator('.document')).toHaveText('never saved')
    await expect(state(again)).toHaveText('Not saved')
  })
})

test('opens again what was open, where it was', async ({ momark }) => {
  const { page } = momark
  await momark.onOpenDialog('b.md', 'c.md')
  await page.getByRole('button', { name: 'Open…' }).click()
  await expect(tabs(page)).toHaveText(['a.md', 'b.md', 'c.md'])
  await page.locator('.tab', { hasText: 'a.md' }).click()
  await expect(activeTab(page)).toHaveText('a.md')
  await current(page).getByText('line 60', { exact: true }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Control+t')
  await expect(activeTab(page)).toHaveText('Untitled')
  await page.keyboard.press('Control+1')
  await expect(activeTab(page)).toHaveText('a.md')
  const top = await current(page).getByText('line 60', { exact: true }).evaluate((p) => p.getBoundingClientRect().top)

  const again = await momark.restart()
  await expect(tabs(again)).toHaveText(['a.md', 'b.md', 'c.md'])
  await expect(activeTab(again)).toHaveText('a.md')
  await expect
    .poll(async () => {
      const now = await current(again).getByText('line 60', { exact: true }).evaluate((p) => p.getBoundingClientRect().top)
      return Math.abs(now - top)
    })
    .toBeLessThan(3)
  await expect(current(again).locator('.document')).toBeFocused()
  await again.keyboard.type('!')
  await expect(current(again).getByText('line 60!', { exact: true })).toBeVisible()
})

test('a file that is gone is left out, and one that is double-clicked comes first', async ({ momark }) => {
  const { page, dir } = momark
  await momark.onOpenDialog('b.md')
  await page.getByRole('button', { name: 'Open…' }).click()
  await expect(tabs(page)).toHaveText(['a.md', 'b.md'])
  await rm(join(dir, 'a.md'))
  const again = await momark.restart('c.md')
  await expect(tabs(again)).toHaveText(['b.md', 'c.md'])
  await expect(activeTab(again)).toHaveText('c.md')

  // On an empty page, what was open lately and is not open now.
  await again.keyboard.press('Control+w')
  await expect(tabs(again)).toHaveText(['b.md'])
  await again.keyboard.press('Control+t')
  const recent = current(again).getByRole('navigation', { name: 'Recent documents' })
  await expect(recent.getByRole('button')).toHaveCount(1)
  await recent.getByRole('button', { name: 'c.md' }).click()
  await expect(tabs(again)).toHaveText(['b.md', 'c.md'])
  await again.keyboard.press('Control+w')
  await expect(tabs(again)).toHaveText(['b.md'])
  await again.keyboard.press('Control+t')
  await expect(recent).toBeVisible()
  await expect(current(again).locator('.document')).toBeFocused()
  await again.keyboard.type('x')
  await expect(recent).toHaveCount(0)
})

test('the File menu lists recent documents', async ({ momark }) => {
  const { app } = momark
  const labels = () =>
    app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()!.items[0]!.submenu!
      return file.items.find(({ label }) => label === 'Recent documents')!.submenu!.items.map(({ label }) => label)
    })
  await expect.poll(labels).toEqual(['a.md', '', 'Clear the list'])
  await app.evaluate(({ Menu }) => {
    const file = Menu.getApplicationMenu()!.items[0]!.submenu!
    file.items.find(({ label }) => label === 'Recent documents')!.submenu!.items.at(-1)!.click()
  })
  await expect.poll(labels).toEqual(['Clear the list'])
})

test.describe('finding text', () => {
  test.use({
    files: {
      'a.md': `# Perché\n\nper**ché** no[^1].\n\n${'text\n\n'.repeat(80)}!include [C](c.md)\n\nPERCHE\n\n[^1]: Note.\n`,
      'c.md': 'Il perché del capitolo.\n',
    },
  })

  test('in the document and its chapters', async ({ momark }) => {
    const { page } = momark
    await expect(page.locator('.chapter p')).toHaveCount(1)
    const count = page.locator('.find-count')
    const highlighted = (name: string) =>
      page.evaluate(
        (name) => [...((CSS.highlights.get(name) ?? []) as Iterable<Range>)].map((range) => range.toString()),
        name,
      )
    const place = () =>
      page.evaluate(() => {
        const [range] = [...(CSS.highlights.get('found-current') as unknown as Iterable<Range>)]
        const { top, bottom } = range!.getBoundingClientRect()
        const page = document.querySelector('.page')!.getBoundingClientRect()
        return { visible: top > page.top && bottom < page.bottom, block: range!.startContainer.parentElement!.closest('p, h1')!.textContent }
      })
    await page.locator('.document').focus()
    await page.keyboard.press('Control+f')
    const input = page.getByRole('textbox', { name: 'Find in the document' })
    await expect(input).toBeFocused()
    await page.keyboard.type('perche')
    await expect(count).toHaveText('1 of 4')
    expect(await highlighted('found')).toEqual(['Perché', 'perché', 'perché', 'PERCHE'])
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(count).toHaveText('3 of 4')
    expect(await place()).toEqual({ visible: true, block: 'Il perché del capitolo.' })
    await page.keyboard.press('F3')
    await page.keyboard.press('F3')
    await expect(count).toHaveText('1 of 4')
    await page.keyboard.press('Shift+Enter')
    await expect(count).toHaveText('4 of 4')
    expect(await place()).toEqual({ visible: true, block: 'PERCHE' })

    // Esc goes on writing from there, over what was found.
    await page.keyboard.press('Escape')
    await expect(input).toHaveCount(0)
    expect(await highlighted('found')).toEqual([])
    await page.keyboard.type('because')
    await expect(page.locator('.document > p').getByText('because')).toBeVisible()

    // The document may change while the bar is open.
    await page.getByRole('button', { name: 'Find in the document' }).click()
    await page.keyboard.type('because')
    await expect(count).toHaveText('1 of 1')
    await momark.command('undo')
    await expect(count).toHaveText('Not found')
  })

  test('in the source, with its own bar', async ({ momark }) => {
    const { page } = momark
    await page.getByRole('button', { name: 'Source' }).click()
    await expect(page.locator('.cm-content')).toBeVisible()
    await page.getByRole('button', { name: 'Find in the document' }).click()
    await expect(page.locator('.cm-search')).toBeVisible()
    await expect(page.locator('.find-bar')).toHaveCount(0)
  })
})

test.describe('files dropped from outside', () => {
  test.use({ files: { 'docs/a.md': 'First.\n\nSecond.\n', 'docs/near.png': PICTURE, 'Desktop/My photo.png': PICTURE, 'x.pdf': 'x' }, open: 'docs/a.md' })

  const drop = async (page: Page, x: number, y: number, files: string[]) => {
    const session = await page.context().newCDPSession(page)
    const data = { items: [], files, dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop'] as const) {
      await session.send('Input.dispatchDragEvent', { type, x, y, data })
      if (type === 'dragOver') await page.waitForTimeout(60)
    }
  }

  test('pictures are copied next to the document', async ({ momark }) => {
    const { page, dir } = momark
    const [first, second] = await page
      .locator('.document > p')
      .evaluateAll((all) => all.map((p) => p.getBoundingClientRect().toJSON() as DOMRect))
    await drop(page, first!.x + 80, (first!.bottom + second!.top) / 2, [join(dir, 'Desktop/My photo.png')])
    await expect(page.locator('.document .image img')).toHaveCount(1)
    await expect
      .poll(() => page.locator('.document .image img').evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBe(640)
    await momark.command('save')
    const expected = 'First.\n\n![My photo](images/My%20photo.png)\n\nSecond.\n'
    await expect.poll(() => momark.read('docs/a.md')).toBe(expected)
    expect(await readdir(join(dir, 'docs/images'))).toEqual(['My photo.png'])

    // Those already there are not copied; other files are refused.
    const box = (await page.locator('.document > p').first().boundingBox())!
    await drop(page, box.x + box.width - 5, box.y + box.height / 2, [join(dir, 'docs/near.png'), join(dir, 'x.pdf')])
    await expect(page.getByRole('status')).toContainText('Only pictures')
    await momark.command('save')
    await expect.poll(() => momark.read('docs/a.md')).toBe(expected.replace('First.', 'First.![near](near.png)'))
    expect(await readdir(join(dir, 'docs/images'))).toEqual(['My photo.png'])
  })

  test('in the source too', async ({ momark }) => {
    const { page, dir } = momark
    await page.getByRole('button', { name: 'Source' }).click()
    const line = (await page.locator('.cm-line').first().boundingBox())!
    await drop(page, line.x + line.width - 5, line.y + 5, [join(dir, 'Desktop/My photo.png')])
    await expect(page.locator('.cm-line').first()).toHaveText('First.![My photo](images/My%20photo.png)')
  })
})

test.describe('the terminal', () => {
  test.use({ files: { 'my $docs; & more/a.md': 'Text.\n' }, open: 'my $docs; & more/a.md' })

  test('opens in the folder of the document, with the latest text', async ({ momark }) => {
    const { app, page, dir } = momark
    await momark.write('terminal', '#!/bin/sh\npwd >> "$(dirname "$0")/opened"\ncat a.md >> "$(dirname "$0")/opened"\n')
    await chmod(join(dir, 'terminal'), 0o755)
    await app.evaluate((_electron, path) => void (process.env.TERMINAL = path), join(dir, 'terminal'))
    const folder = join(dir, 'my $docs; & more')
    const opened = () => momark.read('opened').catch(() => '')

    await page.locator('.document').focus()
    await page.keyboard.press('Control+Home')
    await page.keyboard.type('New ')
    // Playwright has no Italian keyboard.
    await page.evaluate(() =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ò', code: 'Semicolon', ctrlKey: true, bubbles: true, cancelable: true }),
      ),
    )
    await expect.poll(opened).toBe(`${folder}\nNew Text.\n`)
    await page.keyboard.press('Control+`')
    await expect.poll(opened).toBe(`${folder}\nNew Text.\n`.repeat(2))

    // What is done there shows up on coming back.
    await momark.write('my $docs; & more/a.md', 'By an agent.\n')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.locator('.document')).toHaveText('By an agent.')
  })
})
