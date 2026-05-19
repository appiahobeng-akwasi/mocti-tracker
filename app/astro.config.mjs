// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';

/*
  output: 'server' enables the API route at /api/cron/weekly-digest, which
  Vercel cron pings every Monday at 07:00 UTC (see vercel.json). Every
  existing page sets `export const prerender = true` so they are still
  shipped as static HTML; only the API endpoint runs as a function.
*/
export default defineConfig({
  output: 'server',
  adapter: vercel(),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
});
