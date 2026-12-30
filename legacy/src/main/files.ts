import { randomUUID } from 'node:crypto'
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises'

/** What has to survive a load/save round trip besides the text itself. */
export interface FileFormat {
  eol: '\n' | '\r\n'
  bom: boolean
}

export interface LoadedFile {
  text: string
  format: FileFormat
  mtime: number
}

export const DEFAULT_FORMAT: FileFormat = { eol: process.platform === 'win32' ? '\r\n' : '\n', bom: false }

export async function loadFile(path: string): Promise<LoadedFile> {
  const { mtimeMs } = await stat(path)
  const bytes = await readFile(path)
  const raw = decode(bytes)
  const crlf = raw.split('\r\n').length - 1
  const lf = raw.split('\n').length - 1 - crlf
  return {
    text: raw.replace(/\r\n?/g, '\n'),
    format: {
      eol: crlf + lf === 0 ? DEFAULT_FORMAT.eol : crlf > lf ? '\r\n' : '\n',
      bom: bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
    },
    mtime: mtimeMs,
  }
}

/** Old Windows programs still write Windows-1252; reading it as UTF-8 would garble accents. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Write through a temporary file, so a crash can never leave half a document. */
export async function saveFile(path: string, text: string, { eol, bom }: FileFormat): Promise<number> {
  const content = (bom ? '\uFEFF' : '') + (eol === '\n' ? text : text.replace(/\n/g, eol))
  const temporary = `${path}.${randomUUID().slice(0, 8)}.tmp`
  try {
    await writeFile(temporary, content, 'utf8')
    await rename(temporary, path)
  } catch {
    // Sync clients and antivirus can block the rename; write in place instead.
    await rm(temporary, { force: true })
    await writeFile(path, content, 'utf8')
  }
  return modifiedAt(path)
}

export const modifiedAt = async (path: string) => (await stat(path)).mtimeMs
