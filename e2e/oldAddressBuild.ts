import { build } from 'vite';

/** Where the run keeps the build of the app its server serves (playwright.config.ts). */
export const APP_BUILD = `node_modules/.cache/e2e-dist-${process.env.E2E_PORT}`;

/** Builds the page of the old address into a directory of this worker's own and returns it. */
export async function buildOldAddress(name: string): Promise<string> {
  const outDir = `${process.cwd()}/node_modules/.cache/e2e-${name}-${process.pid}`;
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await build({ configFile: 'vite.oldAddress.config.ts', logLevel: 'error', build: { outDir } });
  } finally {
    process.env.NODE_ENV = before;
  }
  return outDir;
}
