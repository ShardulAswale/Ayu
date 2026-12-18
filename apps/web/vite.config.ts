import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const publicRoutes = ['/', '/about', '/services', '/approach', '/insights', '/contact', '/privacy', '/terms'];

function seoFiles(siteUrl: string): Plugin {
  return { name: 'ayu-seo-files', generateBundle() {
    const origin = siteUrl.replace(/\/$/, '');
    const sitemap = origin ? `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${publicRoutes.map(route => `  <url><loc>${origin}${route}</loc></url>`).join('\n')}\n</urlset>\n` : '';
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /dashboard\n${origin ? `Sitemap: ${origin}/sitemap.xml\n` : ''}` });
    if (sitemap) this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap });
  }};
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', '');
  const base = env.VITE_BASE_PATH || '/';
  const backendOrigins: Record<string, string | undefined> = { local: env.FE_LOCAL_API_ORIGIN, dev: env.FE_DEV_API_ORIGIN, prod: env.FE_PROD_API_ORIGIN };
  const selectedOrigin = backendOrigins[env.FE_ENV || 'local'];
  return {
  base,
  server: command === 'serve' && selectedOrigin ? { proxy: { '/api': { target: selectedOrigin, changeOrigin: true, secure: true, rewrite: path => path.replace(/^\/api(?=\/|$)/, '') } } } : undefined,
  plugins: [react(), seoFiles(env.VITE_SITE_URL || ''), VitePWA({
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
      navigateFallbackDenylist: [/^\/(?:signin|login)(?:\/|$)/, /^\/dashboard(?:\/|$)/, /^\/api(?:\/|$)/],
      cleanupOutdatedCaches: true, skipWaiting: true, clientsClaim: true,
      runtimeCaching: [],
    }
  })],
  };
});
