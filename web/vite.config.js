import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    // Alamat situs untuk pratinjau link (WhatsApp/Facebook butuh URL gambar lengkap). Isi VITE_SITE_URL saat build.
    { name: 'site-url', transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', (process.env.VITE_SITE_URL || '').replace(/\/$/, '')) },
    react(),
    VitePWA({
      // Build aplikasi native (Capacitor/Electron) tidak butuh service worker.
      disable: process.env.NATIVE_BUILD === 'true',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'ball.png', 'court.jpg', 'icons/badge-72.png'],
      manifest: {
        name: 'FutsalYuk — Booking Lapangan Futsal',
        short_name: 'FutsalYuk',
        description: 'Cari lapangan futsal, pilih jam, dan bayar dari HP.',
        lang: 'id',
        start_url: '/login',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#071533',
        theme_color: '#1E4FD8',
        categories: ['sports', 'lifestyle'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Tampilan aplikasi tersedia offline; data API selalu diambil langsung (jadwal harus terbaru).
        navigateFallback: '/index.html',
        // Penerima Web Push (lihat public/push-sw.js)
        importScripts: ['push-sw.js'],
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,woff2}'],
        globIgnores: ['panduan/**'],
        navigateFallbackDenylist: [/^\/panduan\/.*\.pdf$/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
});
