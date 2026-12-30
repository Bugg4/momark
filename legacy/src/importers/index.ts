import type { Importer } from './types'

export interface ImportFormat {
  /** Key of its name in the translations. */
  name: 'formatWord'
  extensions: string[]
  /** Loaded only when it is needed. */
  load(): Promise<Importer>
}

export const IMPORT_FORMATS: ImportFormat[] = [
  {
    name: 'formatWord',
    extensions: ['docx', 'docm', 'dotx'],
    load: async () => (await import('./docx')).docxImporter,
  },
]

export const formatOf = (path: string) => {
  const extension = /\.([^.\\/]+)$/.exec(path)?.[1]?.toLowerCase()
  return IMPORT_FORMATS.find(({ extensions }) => extension !== undefined && extensions.includes(extension))
}
