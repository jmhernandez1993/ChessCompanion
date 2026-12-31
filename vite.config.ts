import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

const icons: Plugin = {
  name: 'pwa-tags',
  transformIndexHtml: (html) => html.replace('<!--pwa-->', `<link rel="icon" type="image/svg+xml" href="./favicon.svg" />
    <link rel="apple-touch-icon" href="./apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Chess" />`),
}

// `npm run build` makes the installable app; `npm run build:preview` makes one page to try in chat.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILT__: JSON.stringify(new Date().toISOString()) },
  build: mode === 'preview' ? { outDir: 'dist-preview', assetsInlineLimit: 1e8, minify: false } : {},
  worker: { format: 'es' as const },
  plugins: mode === 'preview' ? [react(), viteSingleFile({ removeViteModuleLoader: true })] : [
    react(), icons,
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Chess Companion', short_name: 'Chess', description: "Capablanca's lessons, daily puzzles and a computer opponent.",
        start_url: '.', scope: '.', display: 'standalone', orientation: 'portrait', background_color: '#4b3527', theme_color: '#4b3527',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,json,woff2,webmanifest,wasm,webp}'] },
    }),
  ],
}))
