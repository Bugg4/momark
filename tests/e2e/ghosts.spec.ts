import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

const LONG = 'some more words to make the line wrap '.repeat(4)
const MAIN = `---
momark:
  heading-numbering: 1.2.3
---

# Title

###### Small **bold** title

Plain ${LONG}**bold ${LONG}*both* end** ${LONG}*it* ~~no~~ \`code\` [site](https://example.org/a/long/address) end.

***both*** and **a**b

- item **bold**

> quote *it*

| A **b** | C |
| --- | --- |
| *d* | e |

\`\`\`js
let x
\`\`\`

<!-- omit from toc -->
## Left out
`

/** Text of all ghosts now on screen, in document order. */
const shown = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.document *')].flatMap((element) =>
      ['::marker', '::before', '::after'].flatMap((pseudo) => {
        // Before a heading there may be its number.
        if (pseudo === '::before' && element.matches('h1, h2, h3, h4, h5, h6')) return []
        const { content } = getComputedStyle(element, pseudo)
        const isGhost = [...element.attributes].some(({ name }) => name.startsWith('data-ghost'))
        return isGhost && content !== 'none' && content !== 'normal' && content !== '"⊘"' ? [JSON.parse(content) as string] : []
      }),
    ),
  )

/** Where every single character is, and how large the page is. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('.document')!
    const boxes: string[] = [`${root.scrollWidth} ${root.scrollHeight}`]
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const top = root.getBoundingClientRect().top
    while (walker.nextNode()) {
      const text = walker.currentNode as Text
      for (let i = 0; i < text.length; i++) {
        const range = document.createRange()
        range.setStart(text, i)
        range.setEnd(text, i + 1)
        const { left, top: y, width, height } = range.getBoundingClientRect()
        boxes.push([text.data[i], ...[left, y - top, width, height].map((n) => n.toFixed(2))].join(' '))
      }
    }
    return boxes
  })

test.describe('existing text', () => {
  test.use({ open: 'a.md', files: { 'a.md': MAIN } })

  test('nothing moves, wherever the cursor is', async ({ momark }) => {
    const { page } = momark
    await page.locator('.document h1').click()
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await expect.poll(() => shown(page)).toEqual([])
    await expect(page.locator('.document [data-number]')).toHaveCount(3)
    const before = await layout(page)

    await page.locator('.document').focus()
    await page.keyboard.press('Control+Home')
    const seen = new Set<string>()
    const steps = await page.evaluate(() => document.querySelector('.document')!.textContent!.length + 30)
    for (let i = 0; i < steps; i++) {
      const ghosts = (await shown(page)).join('|')
      if (!seen.has(ghosts)) {
        const after = await layout(page)
        const moved = after.flatMap((box, at) => (box === before[at] ? [] : [`${before[at]} -> ${box}`]))
        expect(moved.slice(0, 5), `with ${ghosts}`).toEqual([])
        expect(after.length).toBe(before.length)
      }
      seen.add(ghosts)
      await page.keyboard.press('ArrowRight')
    }
    expect([...seen].sort()).toEqual(
      [
        '',
        '# ',
        '## ',
        '###### ',
        '###### |**|**',
        '**|**',
        '**|*|*|**',
        '*|*',
        '***|***',
        '[|](https://example.org/a/long/address)',
        '```js|```',
        '`|`',
        '~~|~~',
      ].sort(),
    )
    await momark.command('save')
    expect(await momark.read('a.md')).toBe(MAIN)
  })

  test('the ghost of a heading is spaced like real text', async ({ momark }) => {
    const { page } = momark
    await page.locator('.document h1').click()
    const styles = await page.locator('.document h1').evaluate((h1) =>
      [undefined, '::marker'].map((pseudo) => {
        const { fontFamily, fontSize, fontWeight, letterSpacing } = getComputedStyle(h1, pseudo)
        return [fontFamily, fontSize, fontWeight, letterSpacing]
      }),
    )
    expect(styles[1]).toEqual(styles[0])
    expect(await page.locator('.document h1').evaluate((h1) => getComputedStyle(h1, '::marker').whiteSpace)).toBe('pre')
    expect(await shown(page)).toEqual(['# '])
  })
})

test('typing Markdown leaves its characters in sight', async ({ momark }) => {
  const { page } = momark
  await page.keyboard.type('## ')
  await expect.poll(() => shown(page)).toEqual(['## '])
  await page.keyboard.type('Hi')
  await page.getByLabel('Text style').selectOption('3')
  await expect.poll(() => shown(page)).toEqual(['### '])
  await page.keyboard.press('Enter')
  await expect.poll(() => shown(page)).toEqual([])
  await page.keyboard.type('some **bold**')
  await expect.poll(() => shown(page)).toEqual(['**', '**'])
  await page.keyboard.type(' text')
  await expect.poll(() => shown(page)).toEqual([])
  await momark.onSaveDialog('a.md')
  await momark.command('save')
  await expect.poll(() => momark.read('a.md').catch(() => '')).toBe('### Hi\n\nsome **bold** text\n')
})
