import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Neon Salvage',
        short_name: 'Neon Salvage',
        description: 'A neon 3D car-soccer arena.',
        theme_color: '#09051a',
        background_color: '#09051a',
        display: 'standalone',
        orientation: 'landscape',
        start_url: './',
        scope: './',
        icons: [{ src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
      }
    })
  ]
});
