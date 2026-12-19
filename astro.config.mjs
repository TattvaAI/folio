import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://shivanshbansal.is-a.dev',
  integrations: [sitemap()],
  vite: { build: { chunkSizeWarningLimit: 700 } }, // three.js, loaded after the page is readable
});
