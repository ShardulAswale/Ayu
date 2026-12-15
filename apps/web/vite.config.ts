import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  const base = '/';
  return {
  base,
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: [],
    manifest: {
      name: 'Ayu — By Shruti Kulkarni', short_name: 'Ayu',
      description: 'Nutrition and wellness by Shruti Kulkarni.',
      theme_color: '#153e35', background_color: '#f6f8f4',
      display: 'standalone', start_url: base, scope: base,
      icons: [{ src: `${base}icon.svg`, sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg}'],
      navigateFallback: `${base}index.html`,
      cleanupOutdatedCaches: true, skipWaiting: true, clientsClaim: true,
      runtimeCaching: [],
    }
  })],
  };
});
