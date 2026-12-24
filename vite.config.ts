/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { betaInfo, isBetaBuild, readPendingNotes } from './scripts/beta-lib.mjs';

// A preview build of a branch on Cloudflare Pages (REL5), or null for production.
const beta = isBetaBuild(process.env) ? betaInfo(process.env, readPendingNotes()) : null;

// GitHub Pages serves the app from /fig-tracker/. Beta previews have their own host.
const base = beta ? '/' : '/fig-tracker/';
const appName = beta ? 'Fig Tracker β' : 'Fig Tracker';

// Read from package.json since Cloudflare Pages runs `npx vite build`, not npm.
const version: string = JSON.parse(readFileSync('package.json', 'utf8')).version;

function commit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  if (process.env.CF_PAGES_COMMIT_SHA) return process.env.CF_PAGES_COMMIT_SHA.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function betaPage(): Plugin {
  return {
    name: 'fig-tracker-beta',
    apply: 'build',
    transformIndexHtml(html) {
      if (!beta) return html;
      return html
        .replace(/<title>[^<]*<\/title>/, `<title>${appName}</title>`)
        .replace('content="Fig Tracker" />', `content="${appName}" />`)
        .replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <meta name="robots" content="noindex, nofollow" />');
    },
    generateBundle() {
      if (beta) this.emitFile({ type: 'asset', fileName: 'robots.txt', source: 'User-agent: *\nDisallow: /\n' });
    },
  };
}

const LOGIC_TESTS = ['src/engine/**/*.test.ts', 'src/art/**/*.test.ts'];
const DATA_TESTS = [
  'src/data/repo.test.ts',
  'src/data/backup.test.ts',
  'src/data/weather.test.ts',
  'src/data/geocoding.test.ts',
];

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __BETA__: JSON.stringify(beta),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC'),
    __COMMIT__: JSON.stringify(commit()),
  },
  plugins: [
    react(),
    betaPage(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: `${appName} — Orchard Harvest Journal`,
        short_name: appName,
        description: 'Track daily fig harvests, orchard tree history, weather, charts, and shareable harvest cards offline.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#F8F1E3',
        theme_color: '#F8F1E3',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,jpg,woff2}'],
        navigateFallback: `${base}index.html`,
      },
    }),
  ],
  test: {
    testTimeout: 20_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'logic',
          environment: 'node',
          isolate: false,
          include: [...LOGIC_TESTS, 'scripts/**/*.test.mjs'],
        },
      },
      {
        extends: true,
        test: {
          name: 'data',
          environment: 'node',
          isolate: false,
          setupFiles: ['src/test/setup-data.ts'],
          include: DATA_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          isolate: false,
          setupFiles: ['src/test/setup.ts'],
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: [...LOGIC_TESTS, ...DATA_TESTS],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/testUtils.ts', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
      thresholds: {
        lines: 80,
        'src/engine/**': { lines: 95 },
      },
    },
  },
});
