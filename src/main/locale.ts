import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { DEFAULT_LOCALE, isLocale, type Locale, type Translate, translator } from '../shared/i18n'

const file = () => join(app.getPath('userData'), 'language')

/** The chosen language, used from the next start. */
export function savedLocale(): Locale {
  if (isLocale(process.env.MOMARK_LOCALE)) return process.env.MOMARK_LOCALE
  try {
    const saved = readFileSync(file(), 'utf8')
    if (isLocale(saved)) return saved
  } catch {
    // Never chosen.
  }
  return DEFAULT_LOCALE
}

let current: Locale | undefined

/** Stays the same while the program runs, so that all its windows agree. */
export const currentLocale = (): Locale => (current ??= savedLocale())

export const saveLocale = (locale: Locale) => writeFileSync(file(), locale)

export const t: Translate = (key, values) => translator(currentLocale())(key, values)
