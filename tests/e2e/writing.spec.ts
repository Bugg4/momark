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
      const breaks = [...paragraph.querySelectorAll('.line-end, .line-hyphen, .line-break')]
      const planned = breaks.length + 1
      // Lines with too few words are not stretched.
      const loose = breaks.map((end) => end.classList.contains('line-loose'))
      const gaps = [...lines.values()].map((end) => Math.round(right - end))
      return { gaps, loose, planned, lines: gaps.length, height: Math.round(height) }
    })

  const checkLines = async (page: Page, selector: string) => {
    await expect
      .poll(async () => {
        const { gaps, loose, planned, lines } = await ends(page, selector)
        // A hyphen is drawn, not text: its line ends that much earlier. The last line is free.
        const even = gaps.slice(0, -1).every((gap, i) => gap >= -1 && (gap < 9 || loose[i]))
        return { asPlanned: planned === lines, even }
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

test.describe('justified text with marks', () => {
  const words = 'la responsabilità e l’organizzazione della comunicazione con il multidisciplinare accompagnamento '.repeat(6).trim()
  const text = `---\nmomark:\n  justify: true\n---\n\n<ins>${words}</ins>\n\n~~${words}~~\n\n[${words}](https://a.it)\n\n\`${words}\`\n\nhttps://example.org/${'long-address/'.repeat(14)} after it\n\n!include [C](c.md)\n`
  test.use({ open: 'a.md', files: { 'a.md': text, 'c.md': `<ins>${words}</ins>\n\nhttps://example.org/${'long-address/'.repeat(14)}\n` } })
  test('nothing is drawn past the end of the lines', async ({ momark }) => {
    const { page } = momark
    await resize(momark, 1240)
    await expect(page.locator('.document .line-hyphen').first()).toBeAttached()
    await expect(page.locator('.chapter .line-hyphen').first()).toBeAttached()
    const past = () =>
      page.locator('.document p').evaluateAll((paragraphs) =>
        paragraphs.flatMap((paragraph) => {
          const { right } = paragraph.getBoundingClientRect()
          // Also what CSS adds, which is underlined with the rest.
          return [...paragraph.querySelectorAll('*'), paragraph].flatMap((element) =>
            [...element.getClientRects()].filter((box) => box.right > right + 2).map((box) => `${element.tagName}.${element.className} ${Math.round(box.right - right)} ${element.textContent!.slice(-12)}`),
          )
        }),
      )
    await expect.poll(past).toEqual([])
    expect(await page.locator('.page').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    // The space after a long word is still there.
    const space = await page.getByText(' after it').evaluate((paragraph) => {
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
      let node = walker.nextNode() as Text
      while (!node.data.startsWith(' ')) node = walker.nextNode() as Text
      const range = document.createRange()
      range.setStart(node, 0)
      range.setEnd(node, 1)
      return range.getBoundingClientRect().width
    })
    expect(space).toBeGreaterThan(2)
  })
})

test.describe('justified text with little in it', () => {
  const address = `https://example.org/${'long-address/'.repeat(5)}`
  const text = `---\nmomark:\n  justify: true\n---\n\nSee[^1] the ${address} ${address} for more.\n\n!include [C](c.md)\n\n[^1]: Ecco la nota.\n`
  test.use({ open: 'a.md', files: { 'a.md': text, 'c.md': 'Two[^1].\n\n[^1]: Ecco la nota.\n' } })
  test('is not stretched', async ({ momark }) => {
    const { page } = momark
    await resize(momark, 1240)
    await expect(page.locator('.document .line-loose').first()).toBeAttached()
    // Notes fit on one line, their own and those of chapters.
    const heights = () =>
      page.locator('.document > dl p, .chapter-notes p').evaluateAll((all) => all.map((p) => Math.round(p.getBoundingClientRect().height)))
    await expect.poll(heights).toHaveLength(2)
    for (const height of await heights()) expect(height).toBeLessThan(40)
    await expect(page.locator('.document dl [class*="line"]')).toHaveCount(0)
    // "See the" stays together, before the long address.
    const gap = await page.locator('.document > p').first().evaluate((paragraph) => {
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
      while (walker.nextNode() && !walker.currentNode.textContent!.includes(' the')) {}
      const range = document.createRange()
      range.setStart(walker.currentNode, 0)
      range.setEnd(walker.currentNode, 1)
      return range.getBoundingClientRect().width
    })
    expect(gap).toBeLessThan(20)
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

  test.describe('of chapters', () => {
    test.use({
      files: {
        'a.md': 'One[^1].\n\n!include [C](c.md)\n\nThree[^2].\n\n[^1]: First.\n\n[^2]: Third.\n',
        'c.md': 'Two[^1] and more.\n\n!include [D](d.md)\n\n[^1]: Second.\n',
        'd.md': 'Inner[^x].\n\n[^x]: Inside.\n',
      },
    })
    /** What is drawn: the number given by the page, or else the name in the file. */
    const drawn = (page: Page, selector: string) =>
      page.locator('.document-view:not(.hidden)').locator(selector).evaluateAll((elements) =>
        elements
          .filter((element) => element.getClientRects().length)
          .map((element) => {
            const number = (element as HTMLElement).dataset.note ?? (element as HTMLElement).dataset.label
            const text = element.tagName === 'DL' ? ` ${element.querySelector('dd')!.textContent}` : ''
            return `${number}${text}`
          }),
      )

    test('are numbered and listed with the others', async ({ momark }) => {
      const { page } = momark
      const references = 'sup[data-type]'
      const list = 'dl[data-type]'
      await expect.poll(() => drawn(page, references)).toEqual(['1', '2', '3', '4'])
      await expect.poll(() => drawn(page, list)).toEqual(['1 First.', '2 Second.', '3 Inside.', '4 Third.'])
      await expect(page.locator('.chapter sup').first()).toHaveAttribute('title', 'Second.')

      // A new note before the chapter moves the others on. Only its own file changes.
      await page.locator('.document').focus()
      await page.keyboard.press('Control+Home')
      await momark.command('note')
      await page.getByRole('textbox', { name: 'Note' }).fill('New.')
      await page.keyboard.press('Enter')
      await expect.poll(() => drawn(page, references)).toEqual(['1', '2', '3', '4', '5'])
      await expect
        .poll(() => drawn(page, list))
        .toEqual(['1 New.', '2 First.', '3 Second.', '4 Inside.', '5 Third.'])
      await momark.command('save')
      await expect
        .poll(() => momark.read('a.md'))
        .toContain('Three[^3].\n\n[^1]: New.\n\n[^2]: First.\n\n[^3]: Third.\n')

      await momark.onSaveDialog('all.md')
      await momark.command('export')
      await expect
        .poll(() => momark.read('all.md').catch(() => ''))
        .toContain('Three[^5].\n\n[^1]: New.\n\n[^2]: First.\n\n[^3]: Second.\n\n[^4]: Inside.\n\n[^5]: Third.\n')

      // On its own, the chapter has its own numbers.
      await page.locator('.chapter').getByText('and more').click()
      await expect(page.locator('.tab[aria-selected="true"]')).toContainText('c.md')
      await expect.poll(() => drawn(page, references)).toEqual(['1', '2'])
      await expect.poll(() => drawn(page, list)).toEqual(['1 Second.', '2 Inside.'])
      expect(await momark.read('c.md')).toBe('Two[^1] and more.\n\n!include [D](d.md)\n\n[^1]: Second.\n')
    })
  })

  test.describe('in a long document', () => {
    const filler = 'text\n\n'.repeat(60)
    test.use({
      files: {
        'a.md': `Start[^1].\n\n!include [C](c.md)\n\n${filler}[^1]: Own.\n`,
        'c.md': 'Chapter[^1].\n\n[^1]: Of the chapter.\n',
      },
    })
    test('their numbers go to the note and back', async ({ momark }) => {
      const { page } = momark
      const own = page.locator('.document > dl')
      const listed = page.locator('.chapter-notes dl')
      const inText = page.locator('.document > p sup')
      const inChapter = page.locator('.chapter p sup')
      await expect(listed).toHaveCount(1)
      await expect(own).not.toBeInViewport()
      await expect(inText).toHaveCSS('cursor', 'pointer')

      await inText.click()
      await expect(own).toBeInViewport()
      await page.keyboard.type(' More')
      await expect(own).toContainText('Own. More')
      // Both look like links, whether the number is the note's own or drawn.
      const link = await page.locator('.document').evaluate((element) => {
        const probe = element.appendChild(document.createElement('a'))
        const { color } = getComputedStyle(probe)
        probe.remove()
        return `${color} underline`
      })
      const look = (selector: string, pseudo?: string) =>
        page.locator(selector).evaluate((element, pseudo) => {
          const { color, textDecorationLine } = getComputedStyle(element, pseudo)
          return `${color} ${textDecorationLine}`
        }, pseudo)
      expect(await look('.document > dl > dt')).toBe(link)
      expect(await look('.chapter-notes dl', '::before')).toBe(link)
      await own.locator('dt').hover()
      await expect(page.locator('.milkdown')).toHaveAttribute('title', 'Click to go to the text')
      await own.locator('dt').click()
      await expect(inText).toBeInViewport()
      await expect(own).not.toBeInViewport()
      await page.keyboard.type('!')
      await expect(page.locator('.document > p').first()).toHaveText('Start1!.')

      // Drawn by the style: the element itself is empty, so aim at what is seen.
      const box = await inChapter.evaluate((sup) => {
        const { x, y } = sup.getBoundingClientRect()
        for (let dy = -14; dy < 14; dy++) {
          if (document.elementFromPoint(x + 3, y + dy) === sup) return { x: x + 3, y: y + dy + 2 }
        }
        return null
      })
      expect(box).not.toBeNull()
      await page.mouse.click(box!.x, box!.y)
      await expect(listed).toBeInViewport()
      await expect(inChapter).not.toBeInViewport()
      await listed.getByText('Of the chapter.').click()
      await expect(inChapter).toBeInViewport()
      await expect(page.locator('.tab')).toHaveCount(1)
    })
  })

  test.describe('about words and phrases', () => {
    test.use({
      files: {
        'a.md':
          'A plain word.[^1] Then **two words**[^2] and one l’altro[^3][^4].\n\n!include [C](c.md)\n\n' +
          '[^1]: 1\n\n[^2]: 2\n\n[^3]: 3\n\n[^4]: 4\n',
        'c.md': 'In the chapter[^1].\n\n[^1]: 5\n',
      },
    })
    test('light them up', async ({ momark }) => {
      const { page } = momark
      const notes = page.locator('.document > dl > dt, .chapter-notes dd')
      await expect(notes).toHaveCount(5)
      const veils = page.locator('.flash')
      const width = (text: string) =>
        page.evaluate((text) => {
          const walker = document.createTreeWalker(document.querySelector('.document')!, NodeFilter.SHOW_TEXT)
          while (walker.nextNode()) {
            const node = walker.currentNode as Text
            const at = node.data.indexOf(text)
            if (at < 0 || !node.parentElement!.closest('p')) continue
            const range = document.createRange()
            range.setStart(node, at)
            range.setEnd(node, at + text.length)
            const { x, width } = range.getBoundingClientRect()
            return [Math.round(x), Math.round(width)]
          }
          return null
        }, text)
      for (const [i, text] of ['word', 'two words', 'l’altro', 'l’altro', 'chapter'].entries()) {
        await notes.nth(i).click()
        await expect(veils).toHaveCount(1)
        const box = await veils.evaluate((veil) => {
          const { x, width } = veil.getBoundingClientRect()
          return [Math.round(x), Math.round(width)]
        })
        expect(box).toEqual(await width(text))
        await expect(veils).toHaveCount(0)
      }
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

test.describe('links', () => {
  test.use({ open: 'a.md', files: { 'a.md': 'Go to [another](b.md) or [a site](https://example.org/x).\n', 'b.md': '# B\n' } })
  test('open with Ctrl+click, and from the right-click menu', async ({ momark }) => {
    const { app, page } = momark
    await resize(momark, 1240)
    await app.evaluate(({ shell }) => {
      const opened = ((globalThis as { opened?: string[] }).opened = [] as string[])
      shell.openExternal = async (url) => void opened.push(url)
    })
    const opened = () => app.evaluate(() => (globalThis as { opened?: string[] }).opened)
    /** In the middle of it: Playwright would aim at the ghosts that are drawn around it. */
    const click = async (name: string, { key, button }: { key?: 'Control'; button?: 'right' } = {}) => {
      const box = (await page.locator('.document-view:not(.hidden) .document a', { hasText: name }).boundingBox())!
      if (key) await page.keyboard.down(key)
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button })
      if (key) await page.keyboard.up(key)
    }
    const site = page.locator('.document a', { hasText: 'a site' })
    await click('a site')
    // The hand shows only while a click would open it.
    await expect(site).not.toHaveCSS('cursor', 'pointer')
    await expect(page.locator('.milkdown')).toHaveAttribute('title', 'Ctrl+click to open')
    await page.keyboard.down('Control')
    await expect(site).toHaveCSS('cursor', 'pointer')
    await page.keyboard.up('Control')
    await expect(site).not.toHaveCSS('cursor', 'pointer')
    await page.waitForTimeout(150)
    expect(await opened()).toEqual([])
    await click('another', { key: 'Control' })
    await expect(page.locator('.tab[aria-selected="true"]')).toContainText('b.md')
    await page.keyboard.press('Control+w')
    await expect(page.locator('.tab')).toHaveCount(1)
    await click('a site', { key: 'Control' })
    await expect.poll(opened).toEqual(['https://example.org/x'])
    // Both when the cursor is already in it and when it is not.
    await click('a site')
    await click('a site', { key: 'Control' })
    await expect.poll(opened).toHaveLength(2)
    await choose(momark, 'Open the link')
    await click('a site', { button: 'right' })
    await expect.poll(opened).toHaveLength(3)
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
