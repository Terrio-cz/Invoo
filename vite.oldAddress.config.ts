import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { serviceWorkerPlugin } from './tools/serviceWorkerPlugin.ts';

/** A font never goes without its licence, and this build takes nothing of the app's public/. */
function fontLicences(): Plugin {
  return {
    name: 'invoo-font-licences',
    apply: 'build',
    buildStart() {
      for (const name of ['OFL-Gabarito.txt', 'OFL-Onest.txt']) {
        const source = readFileSync(resolve(import.meta.dirname, 'public/licenses', name));
        this.emitFile({ type: 'asset', fileName: `licenses/${name}`, source });
      }
    },
  };
}

// The page at the address Invoo ran at before. Its folder is uploaded there by hand (docs/stara-adresa.md), so it is
// built apart and never gets to invoo.cz. Its sw.js has to lie where the one of the old app did, as it replaces it.
export default defineConfig({
  root: resolve(import.meta.dirname, 'old-address'),
  base: './',
  plugins: [fontLicences(), serviceWorkerPlugin()],
  build: {
    target: 'es2022',
    outDir: resolve(import.meta.dirname, 'dist-old-address/Invoo'),
    emptyOutDir: true,
  },
});
