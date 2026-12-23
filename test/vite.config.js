// Builds the app for test/e2e.mjs: the real source, with src/firebase.js swapped
// for made-up cards held in memory. Never deployed, never touches real data.
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

const path = p => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  root: path('..'),
  build: { outDir: path('../dist-e2e'), emptyOutDir: true },
  plugins: [{
    name: 'fake-firebase',
    enforce: 'pre',
    resolveId: id => /(^|\/)firebase\.js$/.test(id) ? path('./firebase-fake.js') : null,
  }],
})
