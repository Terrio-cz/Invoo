import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { defineConfig, devices } from '@playwright/test';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        address !== null && typeof address === 'object' ? resolve(address.port) : reject(new Error('No free port.')),
      );
    });
  });
}

// Other worktrees run the suite at the same time, so the port comes from the OS. It is asked once, in the runner: the
// workers load this file again and must see the same value.
process.env.E2E_PORT ??= String(await freePort());
const port = process.env.E2E_PORT;
// Each run builds into its own directory: a shared dist/ can be rebuilt by someone else while the suite reads it.
const outDir = `node_modules/.cache/e2e-dist-${port}`;
// Only the runner removes it, on exit, when the server is already stopped or was never started.
if (process.env.TEST_WORKER_INDEX === undefined) {
  process.once('exit', () => {
    try {
      rmSync(new URL(outDir, import.meta.url), { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // A leftover build in the cache must not fail the run.
    }
  });
}
const baseURL = `http://127.0.0.1:${port}/`;
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  // The machine runs other builds at the same time; the default worker count and timeout are too tight under that load.
  // The long waits are for an observable end on a loaded PC; how fast the app is gets measured by speed.mjs, not here.
  workers: ci ? 2 : 4,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    locale: 'cs-CZ',
    timezoneId: 'Europe/Prague',
    trace: 'retain-on-failure',
    // `locale` does not reach the native date field: its day and month order follows the language of the browser itself,
    // which Chromium takes from --lang on Windows and from LANGUAGE on Linux.
    launchOptions: { args: ['--lang=cs-CZ'], env: { ...process.env, LANGUAGE: 'cs' } },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // The production build: the service worker does not exist under `vite dev`.
  webServer: {
    command:
      `pnpm build --outDir ${outDir} && ` +
      `pnpm exec vite preview --outDir ${outDir} --host 127.0.0.1 --port ${port} --strictPort`,
    // Ready only when our own Vite says so: a URL check would accept a foreign server that took the port meanwhile.
    wait: { stdout: new RegExp(`Local:\\s+http://127\\.0\\.0\\.1:${port}/`) },
    timeout: 120_000,
  },
});
