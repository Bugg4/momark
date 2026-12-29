import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, expect, test } from '@playwright/test'

/** The program as installed on Windows, by .github/workflows/release.yml. */
test('writes, saves and has a working terminal', async ({}, info) => {
  const dir = await mkdtemp(join(tmpdir(), 'momark perché '))
  const file = join(dir, 'a.md')
  await writeFile(file, '# Title\r\n\r\nText.\r\n')
  const app = await _electron.launch({
    executablePath: process.env.MOMARK_EXE!,
    args: [file],
    env: { ...(process.env as Record<string, string>), MOMARK_USER_DATA: join(dir, 'profile'), MOMARK_LOCALE: 'it' },
  })
  const page = await app.firstWindow()
  await expect(page.locator('.document h1')).toHaveText('Title')
  // In a new window (1240 wide, more than this screen may have) the tools are on one line.
  const tools = await page
    .locator('.toolbar')
    .evaluate((bar) => [...bar.children].reduce((width, group) => width + group.getBoundingClientRect().width, 16))
  console.log(`Toolbar: ${tools} of 1240`)
  expect(tools).toBeLessThan(1240)
  await page.locator('.document').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('Però.')
  await page.keyboard.press('Control+Home')

  await page.keyboard.press('Control+`')
  const screen = page.locator('.terminal-view .xterm-rows')
  await expect(screen).toContainText('PS ', { timeout: 30_000 })
  // Going there saved the document, with the line ends it had.
  await expect.poll(() => readFile(file, 'utf8')).toMatch(/^# Title\r\n\r\nText\.[^]*Però\.\r\n$/)
  await page.keyboard.type('(Get-Location).Path.EndsWith((Get-Item .).Name); (Get-ChildItem *.md).Name; 40+2\r')
  await expect(screen).toContainText('a.md')
  await expect(screen).toContainText('42')
  await page.keyboard.type("Set-Content a.md 'By an agent.'\r")
  await expect(page.locator('.document > p').first()).toHaveText('By an agent.')
  await page.screenshot({ path: info.outputPath('momark.png') })
  await app.close()
})
