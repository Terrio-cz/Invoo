import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { serviceWorkerPlugin } from './tools/serviceWorkerPlugin.ts';

// Relative asset URLs: the same build works under a GitHub Pages project path and at the root of invoo.cz.
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorkerPlugin()],
  // prenos.html takes over the invoices from the address Invoo ran at before.
  build: { target: 'es2022', rolldownOptions: { input: ['index.html', 'prenos.html'] } },
  // The browser specs in e2e/ belong to Playwright (pnpm test:browser).
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tools/**/*.test.ts'],
    // CPU-heavy tests take several seconds while other builds load the machine; the limit only has to catch a hang.
    testTimeout: 30_000,
  },
});
