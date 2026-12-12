import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { rolldown } from 'rolldown'
import type { Plugin } from 'vite'

/**
 * The ACP client agents download from the hub: src/acp-client/client.mjs
 * bundled with socket.io-client into one Node file, imported by the main
 * process as a string from 'virtual:acp-client'.
 */
function acpClient(): Plugin {
  const id = 'virtual:acp-client'
  const entry = resolve('src/acp-client/client.mjs')
  return {
    name: 'acp-client',
    resolveId: (s) => (s === id ? '\0' + id : null),
    async load(s) {
      if (s !== '\0' + id) return null
      this.addWatchFile(entry)
      const bundle = await rolldown({
        input: entry,
        platform: 'node',
        // Optional speedups of ws; it works without them.
        external: ['bufferutil', 'utf-8-validate'],
        logLevel: 'silent'
      })
      const { output } = await bundle.generate({ format: 'esm', minify: true })
      await bundle.close()
      return `export default ${JSON.stringify(output[0].code)}`
    }
  }
}

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': resolve('src/shared') } },
    plugins: [acpClient()]
  },
  preload: {
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    resolve: { alias: { '@shared': resolve('src/shared') } },
    plugins: [react(), tailwindcss()]
  }
})
