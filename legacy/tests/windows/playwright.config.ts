import { defineConfig } from '@playwright/test'

export default defineConfig({ testDir: '.', outputDir: '../../test-results', timeout: 60_000 })
