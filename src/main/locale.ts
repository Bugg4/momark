import { app } from 'electron'
import { type Locale, type Translate, toLocale, translator } from '../shared/i18n'

export const currentLocale = (): Locale => toLocale(process.env.MOMARK_LOCALE ?? app.getLocale())

export const t: Translate = (key, values) => translator(currentLocale())(key, values)
