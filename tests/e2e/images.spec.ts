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
