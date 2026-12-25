import { defineConfig } from 'vite';
import { resolve, basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { headerHTML, filtersHTML, contactHTML, footerHTML } from './src/components/markup.js';
import { CF_ANALYTICS_TOKEN } from './src/config.js';

// The footer links to photo credits only once some food has photos.
const hasPhotos = () => Object.keys(JSON.parse(readFileSync(new URL('./src/data/images.json', import.meta.url), 'utf8'))).length > 0;

const PAGE_BY_FILE = { 'index.html': 'table', 'examples.html': 'examples', 'why.html': 'why', 'contact.html': 'contact', 'my-foods.html': 'mine', 'taste-lab.html': 'lab', 'credits.html': 'credits' };

// Writes the header and filter bar into each page's HTML, so they show
// immediately instead of popping in after the JavaScript loads.
const prerenderShell = () => ({
  name: 'prerender-shell',
  transformIndexHtml: {
    order: 'pre',
    handler(html, ctx) {
      const page = PAGE_BY_FILE[basename(ctx.filename)] ?? 'table';
      return html
        .replace('<!--header-->', headerHTML(page))
        .replace('<!--filters-->', filtersHTML())
        .replace('<!--contact-->', contactHTML())
        .replace('<!--footer-->', footerHTML(page, { photos: hasPhotos() }));
    },
  },
});

// Cloudflare Web Analytics (no cookies): adds the beacon before </body> on
// every page of the built site. Not in dev, so local testing isn't counted.
const analytics = () => ({
  name: 'cloudflare-analytics',
  apply: 'build',
  transformIndexHtml() {
    if (!CF_ANALYTICS_TOKEN) return [];
    return [{
      tag: 'script',
      attrs: { defer: true, src: 'https://static.cloudflareinsights.com/beacon.min.js', 'data-cf-beacon': JSON.stringify({ token: CF_ANALYTICS_TOKEN }) },
      injectTo: 'body',
    }];
  },
});

export default defineConfig({
  // Relative paths so the build works on GitHub Pages (/repo-name/),
  // Cloudflare Pages, Netlify or any static host without changes.
  base: './',
  plugins: [prerenderShell(), analytics()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        examples: resolve(import.meta.dirname, 'examples.html'),
        why: resolve(import.meta.dirname, 'why.html'),
        contact: resolve(import.meta.dirname, 'contact.html'),
        mine: resolve(import.meta.dirname, 'my-foods.html'),
        lab: resolve(import.meta.dirname, 'taste-lab.html'),
        credits: resolve(import.meta.dirname, 'credits.html'),
      },
    },
  },
});
