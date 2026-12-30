import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

const PICTURE = readFileSync('examples/immagini/paesaggio.png') // 640 × 240
const MAIN = '# T\n\n*  as   is\n\n![Cat](cat.png)\n\n!include [One](one.md)\n'

test.use({
  open: 'a.md',
  files: { 'a.md': MAIN, 'cat.png': PICTURE, 'one.md': '<img src="cat.png" alt="Small" width="50">\n' },
})

const picture = (page: Page) => page.locator('.document .image img')
const width = (page: Page) => picture(page).evaluate((img) => Math.round(img.getBoundingClientRect().width))

async function drag(page: Page, dx: number, drop = true) {
  await picture(page).scrollIntoViewIfNeeded()
  await picture(page).hover()
  const box = (await page.locator('.image-resize').boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y)
  await page.mouse.move(x + dx, y)
  if (drop) await page.mouse.up()
}

test('drag the corner, undo, cancel, and go back to the original size', async ({ momark }) => {
  const { app, page } = momark
  await (await app.browserWindow(page)).evaluate((w) => w.setSize(1400, 900))
  await expect.poll(() => width(page)).toBe(640)
  await expect(page.locator('.chapter img')).toHaveCSS('width', '50px')

  await drag(page, -340)
  await expect.poll(() => width(page)).toBe(300)
  const resized = MAIN.replace('![Cat](cat.png)', '<img src="cat.png" alt="Cat" width="300">')
  await momark.command('save')
  await expect.poll(() => momark.read('a.md')).toBe(resized)
  expect(await picture(page).evaluate((img) => Math.round(img.getBoundingClientRect().height))).toBe(113)

  await momark.command('undo')
  await expect.poll(() => width(page)).toBe(640)
  await momark.command('redo')
  await expect.poll(() => width(page)).toBe(300)

  await drag(page, 100, false)
  expect(await width(page)).toBe(400)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await width(page)).toBe(300)

  // Never wider than the page.
  await drag(page, 900)
  await expect.poll(() => width(page)).toBe(704)

  await page.reload()
  await expect.poll(() => width(page)).toBe(300)
  await picture(page).hover()
  await page.locator('.image-resize').dblclick()
  await expect.poll(() => width(page)).toBe(640)
  await momark.command('save')
  await expect.poll(() => momark.read('a.md')).toBe(MAIN)
})

test.describe('dragging a picture', () => {
  const cat = '<img src="cat.png" alt="Cat" width="120">'
  const text = `First words here.\n\nSecond one.\n\n${cat}\n\nLast.\n`
  test.use({ files: { 'a.md': text, 'cat.png': PICTURE } })

  test('shows where it will land', async ({ momark }) => {
    const { app, page } = momark
    await (await app.browserWindow(page)).evaluate((w) => w.setSize(1100, 800))
    await expect.poll(() => width(page)).toBe(120)
    const cursor = page.locator('.drop-cursor')
    const dragTo = async (x: number, y: number) => {
      const box = (await picture(page).boundingBox())!
      await page.mouse.move(box.x + 40, box.y + 20)
      await page.mouse.down()
      await page.mouse.move(box.x + 45, box.y + 15, { steps: 3 })
      await page.mouse.move(x, y, { steps: 5 })
      // Entering an element is an event of its own; a real drag goes on sending more.
      await page.mouse.move(x, y)
    }
    const middle = async () => {
      const box = await cursor.boundingBox()
      return box && { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), flat: box.width > box.height }
    }
    const save = async (expected: string) => {
      await expect(cursor).toHaveCount(0)
      await momark.command('save')
      await expect.poll(() => momark.read('a.md')).toBe(expected)
    }

    // In the text: upright, right where the letters part.
    const gap = await page.locator('.document > p').first().evaluate((p) => {
      const range = document.createRange()
      range.setStart(p.firstChild!, 0)
      range.setEnd(p.firstChild!, 'First '.length)
      const { right, y, height } = range.getBoundingClientRect()
      return { x: right, y: y + height / 2 }
    })
    await dragTo(gap.x + 1, gap.y)
    await expect.poll(middle).toEqual({ x: Math.round(gap.x), y: Math.round(gap.y), flat: false })
    await page.mouse.up()
    await save(`First ${cat}words here.\n\nSecond one.\n\nLast.\n`)

    await momark.command('undo')
    await save(text)

    // Between two paragraphs: a line across the page.
    const [first, second] = await page
      .locator('.document > p')
      .evaluateAll((all) => all.slice(0, 2).map((p) => p.getBoundingClientRect().toJSON() as DOMRect))
    const between = (first!.bottom + second!.top) / 2
    await dragTo(first!.x + 60, between)
    await expect
      .poll(middle)
      .toEqual({ x: Math.round(first!.x + first!.width / 2), y: Math.round(between), flat: true })
    await page.mouse.up()
    await save(`First words here.\n\n${cat}\n\nSecond one.\n\nLast.\n`)
  })
})
