import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: { build: { rollupOptions: { input: 'src/main/index.ts', external: ['node-pty'] } } },
  preload: {
    build: {
      rollupOptions: {
        input: 'src/preload/index.ts',
        // Sandboxed preload scripts have to be CommonJS.
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: { plugins: [react()] },
})
