import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

/** Uses a preinstalled Chromium when PW_CHROMIUM points at one, otherwise Playwright's own download. */
const local = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
export default defineConfig({
  testDir: 'tests/e2e', timeout: 120_000, expect: { timeout: 20_000 }, workers: 1, reporter: [['list']],
  use: { baseURL: 'http://localhost:4300', actionTimeout: 15_000, launchOptions: { executablePath: existsSync(local) ? local : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] } },
  webServer: [
    { command: 'node tests/helpers/upstash-shim.mjs', port: 6396, reuseExistingServer: false },
    { command: 'npx vite build --mode e2e --outDir dist-e2e && node scripts/serve.mjs', url: 'http://localhost:4300', env: { PORT: '4300', DIST: 'dist-e2e', KV_REST_API_URL: 'http://127.0.0.1:6396', KV_REST_API_TOKEN: 'test-token' }, reuseExistingServer: false, timeout: 60_000 },
    { command: 'npx vite build && node scripts/serve.mjs', url: 'http://localhost:4301', env: { PORT: '4301', DIST: 'dist' }, reuseExistingServer: false, timeout: 60_000 },
    // the same shipped files, without any test hook, against the isolated Redis
    { command: 'node scripts/serve.mjs', url: 'http://localhost:4302', env: { PORT: '4302', DIST: 'dist', KV_REST_API_URL: 'http://127.0.0.1:6396', KV_REST_API_TOKEN: 'test-token' }, reuseExistingServer: false, timeout: 60_000 },
  ],
});
