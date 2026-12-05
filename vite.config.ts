import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const isCapacitorBuild = process.env.CAPACITOR_BUILD === 'true';

export default defineConfig({
  base: isCapacitorBuild ? './' : '/foundry-lift/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      disable: isCapacitorBuild,
      registerType: 'prompt',
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'icon-192.png',
        'icon-512.png',
        'sw-notifications.js',
      ],
      manifest: {
        name: 'Foundry — Hybrid Strength & Running',
        short_name: 'Foundry',
        description:
          'Offline-first hybrid strength, mobility, and running training platform with watch sync and coaching',
        theme_color: '#F4F6FA',
        background_color: '#F4F6FA',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/foundry-lift/',
        scope: '/foundry-lift/',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        importScripts: ['sw-notifications.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.includes('/exercises/') && url.pathname.endsWith('.jpg'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'foundry-exercise-images-v1',
              expiration: {
                maxEntries: 150,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts'],
  },
});
