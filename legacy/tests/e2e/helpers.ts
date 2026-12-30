import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test as base, _electron, type ElectronApplication, type Page } from '@playwright/test'

export interface App {
  app: ElectronApplication
  page: Page
  dir: string
  /** Run a File/Edit/View command the way the native menu does. */
  command(name: string, page?: Page): Promise<void>
  read(name: string): Promise<string>
  write(name: string, content: string | Uint8Array): Promise<void>
  /** Answer the next native dialogs. */
  onOpenDialog(...names: string[]): Promise<void>
  onSaveDialog(name: string): Promise<void>
  onMessageBox(response: number): Promise<void>
  /** Close the window as the user does, and start the program again. */
  restart(...open: string[]): Promise<Page>
  /** As if the power had gone, then start again. */
  crash(): Promise<Page>
}

interface Options {
  files: Record<string, string | Uint8Array>
  open: string | null
  /** null for a program where it was never chosen. */
  language: string | null
}

export const test = base.extend<Options & { momark: App }>({
  files: [{}, { option: true }],
  open: [null, { option: true }],
  language: ['en', { option: true }],
  momark: async ({ files, open, language }, use) => {
    const dir = await mkdtemp(join(tmpdir(), 'momark-'))
    const write = async (name: string, content: string | Uint8Array) => {
      await mkdir(dirname(join(dir, name)), { recursive: true })
      await writeFile(join(dir, name), content)
    }
    for (const [name, content] of Object.entries(files)) await write(name, content)
    const launch = (paths: string[]) => _electron.launch({
      args: ['--ozone-platform=headless', '.', ...paths.map((name) => join(dir, name))],
      env: { ...(process.env as Record<string, string>), MOMARK_USER_DATA: join(dir, '.profile'), MOMARK_LOCALE: language ?? '' },
    })
    let app = await launch(open ? [open] : [])
    const ready = async () => {
      const page = await app.firstWindow()
      await page.locator('.document, .cm-editor').first().waitFor()
      return page
    }
    const page = await ready()
    await use({
      app,
      page,
      dir,
      write,
      read: (name) => readFile(join(dir, name), 'utf8'),
      command: async (name, target = page) => {
        const window = await app.browserWindow(target)
        const tab = Number(await target.locator('.tab[aria-selected="true"]').getAttribute('data-tab'))
        await window.evaluate((w, args) => w.webContents.send('command', ...args), [tab, name] as const)
      },
      onOpenDialog: (...names) =>
        app.evaluate(({ dialog }, filePaths) => {
          dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as never
        }, names.map((name) => join(dir, name))),
      onSaveDialog: (name) =>
        app.evaluate(({ dialog }, filePath) => {
          dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as never
        }, join(dir, name)),
      onMessageBox: (response) =>
        app.evaluate(({ dialog }, answer) => {
          dialog.showMessageBox = (async () => ({ response: answer })) as never
        }, response),
      restart: async (...paths) => {
        const closed = app.waitForEvent('close')
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close()).catch(() => {})
        await closed
        app = await launch(paths)
        return ready()
      },
      crash: async () => {
        const closed = app.waitForEvent('close')
        app.process().kill('SIGKILL')
        await closed
        app = await launch([])
        return ready()
      },
    })
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
    await app.close().catch(() => {})
    await rm(dir, { recursive: true, force: true })
  },
})

/** The document on screen, when there are several tabs. */
export const current = (page: Page) => page.locator('.document-view:not(.hidden)')
export const tabs = (page: Page) => page.locator('.tab .tab-name')
export const activeTab = (page: Page) => page.locator('.tab[aria-selected="true"] .tab-name')

export async function openSettings(page: Page, category: string) {
  await current(page).getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('dialog').getByRole('button', { name: category, exact: true }).click()
}

export { expect } from '@playwright/test'
