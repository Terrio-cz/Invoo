import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { serviceWorkerPlugin } from './tools/serviceWorkerPlugin.ts';

// The page at the address Invoo ran at before. Its folder is uploaded there by hand (docs/stara-adresa.md), so it is
// built apart and never gets to invoo.cz. Its sw.js has to lie where the one of the old app did, as it replaces it.
export default defineConfig({
  root: resolve(import.meta.dirname, 'old-address'),
  base: './',
  plugins: [serviceWorkerPlugin()],
  build: {
    target: 'es2022',
    outDir: resolve(import.meta.dirname, 'dist-old-address/Invoo'),
    emptyOutDir: true,
  },
});
