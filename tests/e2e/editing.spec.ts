import { expect, test } from './helpers'

const save = async (momark: { command(name: string): Promise<void>; read(name: string): Promise<string> }, file = 'a.md') => {
  await momark.command('save')
  await expect.poll(() => momark.read(file).catch(() => null)).not.toBeNull()
}

test.describe('new document', () => {
  test('toolbar formatting ends up as clean Markdown', async ({ momark }) => {
    const { page } = momark
    await momark.onSaveDialog('a.md')
    await page.keyboard.type('Titolo')
    await page.getByLabel('Text style').selectOption('1')
    await page.keyboard.press('Enter')
    await page.keyboard.type('testo ')
    for (const name of ['Bold', 'Italic', 'Strikethrough', 'Code']) {
      const button = page.getByRole('button', { name, exact: true })
      await button.click()
      await expect(button).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.type(name)
      await button.click()
      await page.keyboard.type(' ')
    }
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Bulleted list' }).click()
    await page.keyboard.type('uno')
    await page.keyboard.press('Enter')
    await page.keyboard.type('due')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Checklist' }).click()
    await page.keyboard.type('fatto')
    await page.locator('li[data-item-type="task"]').click({ position: { x: 10, y: 14 } })
    await expect(page.locator('li[data-checked="true"]')).toHaveCount(1)
    await save(momark)
    expect(await momark.read('a.md')).toBe(
      '# Titolo\n\ntesto **Bold** *Italic* ~~Strikethrough~~ `Code` \n\n- uno\n- due\n\n* [x] fatto\n',
    )
  })

  test('tables: insert, fill, add and remove', async ({ momark }) => {
    const { page } = momark
    await momark.onSaveDialog('a.md')
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Delete row' })).toBeDisabled()
    await page.keyboard.type('A')
    await page.keyboard.press('Tab')
    await page.keyboard.type('B')
    await page.getByRole('button', { name: 'Add column' }).click()
    await expect(page.locator('th')).toHaveCount(4)
    await page.getByRole('button', { name: 'Delete column' }).click()
    await page.getByRole('button', { name: 'Delete column' }).click()
    await expect(page.locator('th')).toHaveCount(2)
    await page.locator('td').first().click()
    await page.keyboard.type('x')
    await page.getByRole('button', { name: 'Add row' }).click()
    await expect(page.locator('tr')).toHaveCount(4)
    for (let i = 0; i < 2; i++) {
      await page.locator('td').last().click()
      await page.getByRole('button', { name: 'Delete row' }).click()
    }
    await expect(page.locator('tr')).toHaveCount(2)
    await save(momark)
    expect(await momark.read('a.md')).toMatch(/^\| A +\| +\|\n\| :-+ \| :-+ \|\n\| x +\| +\|\n$/)
    await page.locator('td').last().click()
    await page.getByRole('button', { name: 'Delete table' }).click()
    await expect(page.locator('table')).toHaveCount(0)
  })

  test('links', async ({ momark }) => {
    const { page } = momark
    await momark.onSaveDialog('a.md')
    await page.keyboard.press('Control+k')
    await page.getByLabel('Text', { exact: true }).fill('sito')
    await page.getByLabel('Address').fill('javascript:alert(1)')
    await page.getByRole('button', { name: 'OK' }).click()
    await expect(page.getByText('This address cannot be used')).toBeVisible()
    await page.getByLabel('Address').fill('www.example.com')
    await page.getByRole('button', { name: 'OK' }).click()
    await save(momark)
    expect(await momark.read('a.md')).toBe('[sito](https://www.example.com)\n')
  })

  test('undo and redo from the toolbar', async ({ momark }) => {
    const { page } = momark
    await page.keyboard.type('ciao')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.locator('.document')).not.toContainText('ciao')
    await page.getByRole('button', { name: 'Redo' }).click()
    await expect(page.locator('.document')).toContainText('ciao')
  })
})

const TRICKY = `---
title: Prova
---

Setext
======

* star   list
* two

+ [ ] plus task

| a | b |
|--|:-:|
| 1 | 2 |

A [ref][r], a note[^1] and <b>html</b>.  
Hard break, www.example.com and ~~old~~.

\`\`\`js
const a = 1
\`\`\`

<div align="center">
block html
</div>

![missing](nope.png "t")

1) one
2) two

***

[r]: https://example.com
[^1]: The note.
`

test.describe('existing document', () => {
  test.use({ open: 'a.md', files: { 'a.md': TRICKY } })

  test('is unchanged after viewing it, and only edited blocks change', async ({ momark }) => {
    const { page } = momark
    const source = page.getByRole('button', { name: 'Source' })
    const formatted = page.getByRole('button', { name: 'Document', exact: true })
    await expect(page.locator('h1')).toHaveText('Setext')
    await source.click()
    await expect(page.locator('.cm-content')).toContainText('title: Prova')
    await formatted.click()
    await page.locator('.document').waitFor()
    await momark.command('save')
    await page.waitForTimeout(300)
    expect(await momark.read('a.md')).toBe(TRICKY)

    await page.locator('li', { hasText: 'two' }).first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' more')
    await momark.command('save')
    await expect.poll(() => momark.read('a.md')).toContain('two more')
    const [before, after] = [TRICKY, await momark.read('a.md')]
    expect(after.split('+ [ ] plus task')[1]).toBe(before.split('+ [ ] plus task')[1])
    expect(after.startsWith('---\ntitle: Prova\n---\n\nSetext\n======\n')).toBe(true)
  })
})

test.describe('files from other programs', () => {
  const latin = Uint8Array.from([0x70, 0x65, 0x72, 0x63, 0x68, 0xe9, 0x0d, 0x0a, 0x0d, 0x0a, 0x78, 0x0d, 0x0a])
  test.use({ open: 'a.md', files: { 'a.md': latin } })

  test('Windows line endings and old encodings survive', async ({ momark }) => {
    const { page } = momark
    await expect(page.locator('.document')).toContainText('perché')
    await page.keyboard.press('Control+End')
    await page.keyboard.type('y')
    await momark.command('save')
    await expect.poll(() => momark.read('a.md')).toBe('perché\r\n\r\nxy\r\n')
  })
})
