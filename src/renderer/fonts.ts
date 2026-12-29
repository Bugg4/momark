/** Chromium's list of the fonts of the system, not yet in TypeScript's types. */
declare global {
  interface Window {
    queryLocalFonts?(): Promise<{ family: string }[]>
  }
}

let families: Promise<string[]> | undefined

/** Has to be called because of a click: the browser requires it. */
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
