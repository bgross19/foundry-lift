import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const isCapacitorBuild = process.env.CAPACITOR_BUILD === 'true';
const isCloudflareHosting =
  process.env.CF_PAGES === '1' || process.env.WORKERS_CI === '1';
const rawBasePath =
  process.env.VITE_BASE_PATH ??
  (isCapacitorBuild ? './' : isCloudflareHosting ? '/' : '/foundry-lift/');
const normalizedBase =
  rawBasePath === './'
    ? './'
    : rawBasePath.endsWith('/')
    ? rawBasePath
    : `${rawBasePath}/`;

export default defineConfig({
  base: normalizedBase,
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
          'Offline-first hybrid strength, mobility, and running training platform with Strava & watch sync',
        theme_color: '#F4F6FA',
        background_color: '#F4F6FA',
        display: 'standalone',
        orientation: 'portrait',
        start_url: normalizedBase,
        scope: normalizedBase,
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
        globIgnores: ['landing.html'],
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
          {
            urlPattern: ({ url }) =>
              url.pathname.includes('/media/exercises/') &&
              (url.pathname.endsWith('.mp4') || url.pathname.endsWith('.webm')),
            handler: 'CacheFirst',
            options: {
              cacheName: 'foundry-exercise-motion-v1',
              expiration: {
                maxEntries: 60,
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
