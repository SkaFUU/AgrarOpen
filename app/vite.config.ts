import { svelte } from '@sveltejs/vite-plugin-svelte'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'

// Service Worker für offline: beim Bauen mit der Liste aller Dateien erzeugen
function offline(): Plugin {
  return {
    name: 'agraropen-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = ['index.html', ...Object.keys(bundle).filter(f => f !== 'index.html'), 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png']
      const src = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8')
        .replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', String(Date.now()))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src })
    },
  }
}

const LIZENZ_DATEIEN: Record<string, URL> = {
  'LICENSE.txt': new URL('../LICENSE', import.meta.url),
  'THIRD-PARTY-NOTICES.txt': new URL('../THIRD-PARTY-NOTICES.md', import.meta.url),
}
// Lizenztext und Lizenzen der Bibliotheken liegen jeder App bei (Hof-Server, Handy, Desktop) – Info-Seite verlinkt sie
function lizenzen(): Plugin {
  return {
    name: 'agraropen-lizenzen',
    generateBundle() {
      for (const [f, src] of Object.entries(LIZENZ_DATEIEN)) this.emitFile({ type: 'asset', fileName: f, source: readFileSync(src, 'utf8') })
    },
    // Testserver (npm run dev): dieselben Dateien ausliefern
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const src = LIZENZ_DATEIEN[(req.url ?? '').split('?')[0].replace(/^\//, '')]
        if (!src) return next()
        res.setHeader('content-type', 'text/plain; charset=utf-8'); res.end(readFileSync(src, 'utf8'))
      })
    },
  }
}

// https: Handy-Speicher (OPFS), Standort und Kamera gibt der Browser nur über https frei.
// Das Zertifikat ist selbst erstellt – am Handy einmal "Trotzdem fortfahren" tippen.
export default defineConfig({
  base: './',
  // Version der App selbst (Handy-App vergleicht damit, ob es eine neuere APK gibt)
  // __PLAY__: Variante für Google Play (AGRAROPEN_PLAY=1, tools/build-android.mjs) – ohne APK-Hinweis und Download-Link
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version),
    __PLAY__: JSON.stringify(process.env.AGRAROPEN_PLAY === '1') },
  plugins: [svelte(), basicSsl(), lizenzen(), offline()],
  server: { host: true, port: 5173 },     // host: auch im Heimnetz erreichbar
  preview: { host: true, port: 4173 },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
})
