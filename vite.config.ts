import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const versionMeta = JSON.parse(
  fs.readFileSync(new URL('./public/version.json', import.meta.url), 'utf-8')
) as { version: string; versionCode: number };

const base = process.env.VITE_BASE_PATH || '/';

function injectSupabasePreconnect() {
  let supabaseOrigin: string | null = null;
  const rawUrl = process.env.VITE_SUPABASE_URL;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        supabaseOrigin = parsed.origin;
      }
    } catch {
      supabaseOrigin = null;
    }
  }
  return {
    name: 'inject-supabase-preconnect',
    transformIndexHtml() {
      if (!supabaseOrigin) return [];
      return [
        {
          tag: 'link',
          attrs: { rel: 'preconnect', href: supabaseOrigin, crossorigin: '' },
          injectTo: 'head' as const,
        },
        {
          tag: 'link',
          attrs: { rel: 'dns-prefetch', href: supabaseOrigin },
          injectTo: 'head' as const,
        },
      ];
    },
  };
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(versionMeta.version),
    __APP_VERSION_CODE__: JSON.stringify(versionMeta.versionCode),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    injectSupabasePreconnect(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: '待办清单 - 日历待办同步',
        short_name: '待办清单',
        description: 'PC 与手机实时同步的月历待办清单',
        theme_color: '#0c0e13',
        background_color: '#0c0e13',
        display: 'standalone',
        orientation: 'any',
        lang: 'zh-CN',
        start_url: base,
        scope: base,
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        globIgnores: ['**/version.json'],
        navigateFallbackDenylist: [/\/version\.json$/],
      },
    }),
  ],
});
