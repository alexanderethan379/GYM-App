/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: {
        // Precache the barcode decoder (WebAssembly) so scanning works offline, plus the Latin font files.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm}', '**/*-latin-wght-normal-*.woff2'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        name: 'Lean 80',
        short_name: 'Lean 80',
        description: 'Personal training and nutrition coach',
        theme_color: '#0e100f',
        background_color: '#0e100f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        // Long-press the installed icon (Android, desktop) for these. iOS ignores shortcuts.
        shortcuts: [
          { name: 'Glance', short_name: 'Glance', description: 'Macros left, next session and today’s to-dos', url: '/glance', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Log food', short_name: 'Food', url: '/food/add', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Start workout', short_name: 'Workout', url: '/train', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Weigh in', short_name: 'Weigh in', url: '/body', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] },
        ],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
