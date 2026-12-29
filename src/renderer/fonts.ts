/** Chromium's list of the fonts of the system, not yet in TypeScript's types. */
declare global {
  interface Window {
    queryLocalFonts?(): Promise<{ family: string }[]>
  }
}

let families: Promise<string[]> | undefined

/**
 * The browser only answers after a click or a key, which opening the settings from
 * the native menu is not: ask at the first one (see App) and remember.
 */
export function systemFonts(): Promise<string[]> {
  families ??= (window.queryLocalFonts?.() ?? Promise.resolve([])).then(
    (fonts) =>
      [...new Set(fonts.map(({ family }) => family))]
        .filter((family) => !/^[.@]/.test(family)) // Internal and vertical variants.
        .sort((a, b) => a.localeCompare(b)),
    (error) => {
      console.error(error)
      families = undefined // Try again next time.
      return []
    },
  )
  return families
}

/** The font as CSS, with the program's own as the fallback. */
export const fontStack = (font: string | null) =>
  font === null ? undefined : `"${font.replace(/["\\\n]/g, '')}", var(--ui)`
