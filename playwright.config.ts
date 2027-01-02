import { createHash } from 'node:crypto';
import { realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { defineConfig, devices } from '@playwright/test';

// The first run in a checkout holds a loopback port derived from its path until it ends, even by a crash. A port taken by
// anything else only means that the run gets its own results directory.
function isFirstRunHere(): Promise<boolean> {
  // The path as the disk spells it: Windows keeps the letter case typed by whoever started the run.
  const checkout = realpathSync.native(import.meta.dirname);
  const hash = createHash('sha256').update(checkout).digest();
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(20_000 + (hash.readUInt32BE(0) % 10_000), '127.0.0.1', () => resolve(true));
    server.unref();
  });
}

const isRunner = process.env.TEST_WORKER_INDEX === undefined;
// Playwright empties the results directory when a run starts, so a second run in the same checkout needs another one. The
// runner decides once: the workers load this file again and must see the same value.
const ownResultsDir = `test-results-${process.pid}`;
process.env.E2E_RESULTS_DIR ??= (await isFirstRunHere()) ? 'test-results' : ownResultsDir;
const resultsDir = process.env.E2E_RESULTS_DIR;
// Each run builds into its own directory: a shared dist/ can be rebuilt by someone else while the suite reads it.
const outDir = `node_modules/.cache/e2e-dist-${process.pid}`;

function removeDir(dir: string): void {
  try {
    rmSync(new URL(dir, import.meta.url), { recursive: true, force: true, maxRetries: 3 });
  } catch {
    // A leftover directory must not fail the run.
  }
}

// Only the runner cleans up, on exit, when the server is already stopped or was never started.
if (isRunner) {
  process.once('exit', (code) => {
    removeDir(outDir);
    // The traces of a failed run stay.
    if (code === 0 && resultsDir === ownResultsDir) removeDir(ownResultsDir);
  });
}
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  outputDir: resultsDir,
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  // The machine runs other builds at the same time; the default worker count and timeout are too tight under that load.
  // The long waits are for an observable end on a loaded PC; they say nothing about the speed of the app.
  workers: ci ? 2 : 4,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    // Known only to the workers: they start after the server has printed its port.
    baseURL: process.env.E2E_PORT === undefined ? undefined : `http://127.0.0.1:${process.env.E2E_PORT}/`,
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
      `pnpm build --outDir ${outDir} && ` + `pnpm exec vite preview --outDir ${outDir} --host 127.0.0.1 --port 0`,
    // Port 0: Vite takes a free port when it starts to listen. A port picked before the build could be taken by another
    // worktree meanwhile. Playwright stores the named group in E2E_PORT.
    wait: { stdout: /Local:\s+http:\/\/127\.0\.0\.1:(?<e2e_port>\d+)\// },
    timeout: 120_000,
  },
});
